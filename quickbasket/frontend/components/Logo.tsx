import Link from 'next/link';

export function Logo() {
  return (
    <Link className="logo" href="/" aria-label="QuickBasket home">
      <span className="logo-icon" aria-hidden="true">q</span>
      <span>
        quick<span className="green">basket</span>
        <small>GROCERIES IN A FLASH</small>
      </span>
    </Link>
  );
}
