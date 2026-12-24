// An ESLint rule for React's first rule of hooks, without another package: a component (or a hook of ours) calls its hooks
// before any early return and never inside a condition, a loop or a callback. React stops the page otherwise ("Rendered more hooks
// than during the previous render"): Trash Pull's co-op page closed on every opening that way in the 1.2.0 build of
// 24 December 2026, with every other check green.
const isHook = (name) => /^use[A-Z]/.test(name ?? "");
const isFunction = (node) => /^(FunctionDeclaration|FunctionExpression|ArrowFunctionExpression)$/.test(node?.type ?? "");
function nameOf(fn) {
  if (fn.id) return fn.id.name;
  let at = fn.parent;
  while (at?.type === "CallExpression") at = at.parent; // memo(() => ...), forwardRef(() => ...)
  return at?.type === "VariableDeclarator" && at.id.type === "Identifier" ? at.id.name : null;
}
const owns = (name) => !!name && (/^[A-Z]/.test(name) || isHook(name));

export default {
  meta: { type: "problem", schema: [], messages: {
    late: "{{hook}} is called after an early return: move it above the return, or the page stops when it renders again.",
    branch: "{{hook}} is called inside a condition or a loop: call it on every render.",
    nested: "{{hook}} is called inside a callback: call it at the top of the component."
  } },
  create(context) {
    const stack = [];
    const enter = (node) => { stack.push({ name: nameOf(node), returned: false }); };
    const leave = () => { stack.pop(); };
    return {
      FunctionDeclaration: enter, FunctionExpression: enter, ArrowFunctionExpression: enter,
      "FunctionDeclaration:exit": leave, "FunctionExpression:exit": leave, "ArrowFunctionExpression:exit": leave,
      "ReturnStatement:exit"() { const top = stack.at(-1); if (top) top.returned = true; },
      CallExpression(node) {
        const callee = node.callee.type === "MemberExpression" ? node.callee.property : node.callee;
        const hook = callee.type === "Identifier" ? callee.name : null;
        const top = stack.at(-1);
        if (!isHook(hook) || !top) return;
        const report = (messageId) => context.report({ node, messageId, data: { hook } });
        if (!owns(top.name)) { if (stack.some((f) => owns(f.name))) report("nested"); return; }
        if (top.returned) return report("late");
        for (let child = node, at = node.parent; at && !isFunction(at); child = at, at = at.parent) {
          if ((/^(IfStatement|ConditionalExpression)$/.test(at.type) && child !== at.test) || (at.type === "LogicalExpression" && child === at.right)
            || /^(For|While|DoWhile|Switch|Catch)/.test(at.type)) return report("branch");
        }
      }
    };
  }
};
