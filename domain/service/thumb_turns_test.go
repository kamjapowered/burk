package service

import (
	"context"
	"errors"
	"io"
	"sync"
	"testing"
	"time"

	"burk/domain/model"
	"burk/domain/port"
)

// heldThumbs is a thumb cache whose every thumbnail, once it has opened
// its source, waits for release: a decode that takes as long as the test
// says. opened gets a key each time a source is opened.
type heldThumbs struct {
	opened  chan string
	release chan struct{}
}

func (h *heldThumbs) Thumb(key, name string, open func() (io.ReadCloser, error)) ([]byte, error) {
	src, err := open()
	if err != nil {
		return nil, err
	}
	src.Close()
	h.opened <- key
	<-h.release
	return []byte("thumb " + key), nil
}

var _ port.Thumbs = (*heldThumbs)(nil)

// TestThumbTurns: thumbDecodes thumbnails are made at once; another waits
// for a turn, and a request done before its turn gives it up.
func TestThumbTurns(t *testing.T) {
	x, _, roots := thumbFixture(sprite("a.png", 512, 512), sprite("b.png", 512, 512), sprite("c.png", 512, 512), sprite("d.png", 512, 512))
	held := &heldThumbs{opened: make(chan string, 8), release: make(chan struct{})}
	x.WithThumbs(held)
	id := func(p string) string { return model.AssetID("assets/sprites!/" + p) }

	t.Run("the_turns_are_2", func(t *testing.T) {
		if thumbDecodes != 2 {
			t.Errorf("thumbDecodes %d, want 2", thumbDecodes)
		}
	})

	var wg sync.WaitGroup
	thumbOf := func(ctx context.Context, p string) <-chan error {
		done := make(chan error, 1)
		wg.Add(1)
		go func() {
			defer wg.Done()
			th, _, err := x.ThumbContext(ctx, roots, id(p))
			th.Close()
			done <- err
		}()
		return done
	}
	first, second := thumbOf(context.Background(), "a.png"), thumbOf(context.Background(), "b.png")
	for range 2 {
		select {
		case <-held.opened:
		case <-time.After(5 * time.Second):
			t.Fatal("two thumbnails did not both start")
		}
	}

	t.Run("a_third_decode_waits_for_a_turn", func(t *testing.T) {
		third := thumbOf(context.Background(), "c.png")
		select {
		case k := <-held.opened:
			t.Fatalf("a third thumbnail (%s) started with two being made", k)
		case <-time.After(100 * time.Millisecond):
		}
		held.release <- struct{}{} // one of the two is made
		select {
		case <-held.opened:
		case <-time.After(5 * time.Second):
			t.Fatal("the third did not start once a turn was free")
		}
		held.release <- struct{}{}
		held.release <- struct{}{}
		for _, done := range []<-chan error{first, second, third} {
			if err := <-done; err != nil {
				t.Errorf("Thumb: %v", err)
			}
		}
	})

	t.Run("a_cancelled_request_gives_up_its_turn", func(t *testing.T) {
		a, b := thumbOf(context.Background(), "a.png"), thumbOf(context.Background(), "b.png")
		<-held.opened
		<-held.opened
		ctx, cancel := context.WithCancel(context.Background())
		waiting := thumbOf(ctx, "d.png")
		time.Sleep(20 * time.Millisecond)
		cancel()
		select {
		case err := <-waiting:
			if !errors.Is(err, context.Canceled) {
				t.Errorf("the cancelled request: %v, want context.Canceled", err)
			}
		case <-time.After(5 * time.Second):
			t.Fatal("the cancelled request still waits for a turn")
		}
		select {
		case k := <-held.opened:
			t.Errorf("the cancelled request's thumbnail (%s) was made", k)
		default:
		}
		held.release <- struct{}{}
		held.release <- struct{}{}
		<-a
		<-b
		// both turns are free again: two more start at once.
		c, d := thumbOf(context.Background(), "c.png"), thumbOf(context.Background(), "d.png")
		for range 2 {
			select {
			case <-held.opened:
			case <-time.After(5 * time.Second):
				t.Fatal("a turn was not given back")
			}
		}
		held.release <- struct{}{}
		held.release <- struct{}{}
		<-c
		<-d
	})
	wg.Wait()
}
