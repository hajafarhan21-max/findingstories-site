export function createPasswordChange({ form, message, fetchFn = (...args) => fetch(...args), readForm = target => Object.fromEntries(new FormData(target)) }) {
  let pending = false;
  return async function submitPasswordChange(event) {
    event.preventDefault();
    if (pending) return false;
    const { current_password, new_password, confirm_password } = readForm(form);
    if (new_password !== confirm_password) { message.textContent = 'The two new passwords do not match.'; return false; }
    pending = true; message.textContent = 'Changing password…';
    try {
      const response = await fetchFn('/api/admin/login', { method:'PATCH', headers:{'Content-Type':'application/json'}, body:JSON.stringify({ current_password, new_password }) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) { message.textContent = data.error || 'The password was not changed.'; return false; }
      form.reset(); message.textContent = 'Password changed. Use the new one next time you sign in.'; return true;
    } catch {
      message.textContent = 'No answer from the server. Sign out and check which password works before trying again.'; return false;
    } finally { pending = false; }
  };
}
