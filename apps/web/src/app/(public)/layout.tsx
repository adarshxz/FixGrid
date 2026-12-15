import Link from 'next/link';
import { Brand } from '@/components/brand';
import Navbar from '@/components/navbar';
import './site.css';
export default function PublicLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="fg-public">
      <a className="sr-only focus:not-sr-only" href="#content">
        Skip to content
      </a>
      <Navbar />
      <main id="content">{children}</main>
      <footer>
        <div className="fg-wrap">
          <Brand />
          <span>Repair smarter. Waste less.</span>
          <Link href="/shops">Find repair services</Link>
          <Link href="/signup?role=technician">Register as repair shop</Link>
          <Link href="/#faq">FAQ</Link>
        </div>
      </footer>
    </div>
  );
}
