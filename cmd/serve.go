package cmd

import (
	"errors"
	"fmt"
	"net"
	"os"
	"os/signal"
	"time"

	"github.com/spf13/cobra"

	"burk/adapter/gamedir"
	"burk/domain/model"
	"burk/domain/service"
	httpview "burk/view/http"
	"burk/view/text"
	"burk/view/ui"
)

// newServe builds burk serve: the browser's interface on a loopback address,
// after a refresh (decisions/0007).
func newServe() *cobra.Command {
	c := &cobra.Command{
		Use:   "serve",
		Short: "browse the packs in the browser, on this machine only",
		Long: "serve refreshes the index, then answers the browser at the url it prints, " +
			"refreshing again before each search. it listens on 127.0.0.1 only; ctrl-c stops it.",
		Args: cobra.NoArgs,
	}
	addr := c.Flags().String("addr", "127.0.0.1:8095", "listen on this loopback address, 127.0.0.1:<port>")
	root := c.Flags().String("root", "", "scan this folder instead of the configured roots")
	c.RunE = func(c *cobra.Command, _ []string) error {
		if err := loopbackAddr(*addr); err != nil {
			return err
		}
		paths, err := rootPaths(*root)
		if err != nil {
			return err
		}
		roots, err := model.NewRoots(paths)
		if err != nil {
			return err
		}
		l, err := net.Listen("tcp", *addr)
		if err != nil {
			return fmt.Errorf("listen on %s: %w: give another port with --addr 127.0.0.1:<port>", *addr, err)
		}
		defer l.Close()
		thumbs, err := thumbsDir()
		if err != nil {
			return err
		}
		config, err := configFile()
		if err != nil {
			return err
		}
		pool := newZipPool()
		defer pool.Close()
		return withIndexOver(pool, roots, func(x *service.Index) error {
			start := time.Now()
			done, err := x.Run(roots, false)
			if err != nil {
				return err
			}
			if err := text.Unreadable(c.ErrOrStderr(), done.Unreadable); err != nil {
				return err
			}
			if done.Wrote() {
				if err := text.Index(c.ErrOrStderr(), done, time.Since(start)); err != nil {
					return err
				}
			}
			fmt.Fprintf(c.OutOrStdout(), "http://%s\n", l.Addr())
			stop := make(chan os.Signal, 1)
			signal.Notify(stop, os.Interrupt)
			defer signal.Stop(stop)
			go func() {
				<-stop
				l.Close()
			}()
			shortlists, err := newShortlists()
			if err != nil {
				return err
			}
			x = x.WithShortlists(shortlists)

			thumbCache := newThumbs(thumbs)
			x = x.WithCache(newRawCache()).WithThumbs(thumbCache)
			// with no games folder in config.json serve still serves; the
			// export tray's api says to add one.
			if games, err := gamesPath(); err == nil {
				x = x.WithGames(gamedir.Games(games))
			}
			err = httpview.Serve(l, httpview.NewSettingsHandler(x, roots, ui.Files(), settingsFile(config), thumbCache.Clear, pool.Close))
			if errors.Is(err, net.ErrClosed) {
				return nil
			}
			return err
		})
	}
	return c
}

// loopbackAddr refuses an addr that is not 127.0.0.1:<port>: [::1] too,
// since the browser's guard knows only localhost and 127.0.0.1.
func loopbackAddr(addr string) error {
	host, _, err := net.SplitHostPort(addr)
	if err != nil || host != "127.0.0.1" {
		return fmt.Errorf("--addr %s: burk serves on loopback only, give 127.0.0.1:<port> (decisions/0007)", addr)
	}
	return nil
}
