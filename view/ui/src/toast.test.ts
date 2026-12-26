import { afterEach, beforeEach, expect, test } from "bun:test";
import { createToaster } from "./toast";
import { elements, fake, fakeDocument, fire } from "../testdata/fake_document";

beforeEach(() => { Reflect.set(globalThis, "document", fakeDocument); });
afterEach(() => { Reflect.deleteProperty(globalThis, "document"); });

test("an alert can be dismissed and identical messages share a toast", () => {
  const toaster = createToaster();
  toaster.error("refused");
  toaster.error("refused");
  const stack = fake(toaster.element);
  expect(stack.childNodes).toHaveLength(1);
  const alert = elements(stack).find((e) => e.getAttribute("role") === "alert")!;
  expect(alert.textContent).toBe("refused×");
  fire(elements(alert).find((e) => e.tagName === "button")!, "click");
  expect(stack.childNodes).toHaveLength(0);
  toaster.dispose();
});

test("the stack evicts the oldest alert at its cap", () => {
  const toaster = createToaster();
  for (const text of ["one", "two", "three", "four"]) toaster.error(text);
  expect(fake(toaster.element).childNodes).toHaveLength(3);
  expect(fake(toaster.element).textContent).toBe("two×three×four×");
  toaster.dispose();
});

test("an alert expires and deduplication refreshes its timer", async () => {
  const toaster = createToaster(60);
  toaster.error("wait");
  await new Promise((resolve) => setTimeout(resolve, 35));
  toaster.error("wait");
  await new Promise((resolve) => setTimeout(resolve, 35));
  expect(fake(toaster.element).childNodes).toHaveLength(1);
  await new Promise((resolve) => setTimeout(resolve, 35));
  expect(fake(toaster.element).childNodes).toHaveLength(0);
  toaster.dispose();
});
