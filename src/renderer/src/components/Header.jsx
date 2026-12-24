/** Page header. Also the window's drag handle, clear of the Windows controls. */
export function Header({ title, subtitle, children }) {
  return (
    <header className="page-head drag">
      <div>
        <h1>{title}</h1>
        {subtitle && <p>{subtitle}</p>}
      </div>
      {children}
    </header>
  );
}
