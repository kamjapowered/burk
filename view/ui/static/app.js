// view/ui/src/dom.ts
function h(tag, attrs, ...children) {
  throw new Error("todo");
}

// view/ui/src/main.ts
document.body.replaceChildren(h("main", {}, "burk"));
