import Navbar from './Navbar';
import Footer from './Footer';

export default function PublicLayout({ active, children }) {
  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--text)]">
      <Navbar active={active} />
      <main>{children}</main>
      <Footer />
    </div>
  );
}
