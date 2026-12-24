import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import { ErrorText, Field, Icon } from '../components/ui.jsx';

export function Login({ onLogin }) {
  const [users, setUsers] = useState([]);
  const [userId, setUserId] = useState(null);
  const [pin, setPin] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api('auth.users').then(
      (list) => {
        setUsers(list);
        setUserId(list[0]?.id ?? null);
      },
      (e) => setError(e.message),
    );
  }, []);

  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      onLogin(await api('auth.login', { userId, pin }));
    } catch (e) {
      setError(e.message);
      setPin('');
      setBusy(false);
    }
  }

  return (
    <main className="login">
      <div className="login-brand"><Icon name="store" /><strong>Konbini POS</strong></div>
      <form className="stack" onSubmit={submit}>
        <h1>Who’s at the register?</h1>
        <div className="people" role="radiogroup" aria-label="Who is signing in">
          {users.map((user) => (
            <button
              key={user.id}
              type="button"
              role="radio"
              aria-checked={user.id === userId}
              onClick={() => {
                setUserId(user.id);
                setError(null);
                document.getElementById('pin').focus();
              }}
            >
              <strong>{user.displayName}</strong>
              <span>{user.role === 'manager' ? 'Manager' : 'Cashier'}</span>
            </button>
          ))}
        </div>
        <Field label="PIN">
          <input
            id="pin"
            type="password"
            inputMode="numeric"
            autoComplete="off"
            maxLength={8}
            value={pin}
            onChange={(event) => setPin(event.target.value.replace(/\D/g, ''))}
            autoFocus
          />
        </Field>
        <ErrorText>{error}</ErrorText>
        <button type="submit" className="primary large" disabled={busy || userId === null || pin.length < 4}>Sign in</button>
      </form>
    </main>
  );
}
