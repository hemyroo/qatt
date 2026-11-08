/** Resolve only declarative locators; no recorded JavaScript is executed. */
export function locate(page, target) {
  const root = target.scope ? locate(page, target.scope) : page;
  let result;
  if (target.css) result = root.locator('css=' + target.css);
  else if (target.text !== undefined) result = root.getByText(target.text, { exact: true });
  else if (target.label !== undefined) result = root.getByLabel(target.label, { exact: true });
  else result = root.getByRole(target.role, { name: target.name, exact: true });
  if (target.has_text !== undefined) result = result.filter({ hasText: target.has_text });
  if (target.index !== undefined) result = result.nth(target.index);
  return result;
}
