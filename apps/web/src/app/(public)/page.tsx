import Image from 'next/image';
import Link from 'next/link';
import { ChevronDown } from 'lucide-react';
import { Button } from '@/components/ui/button';

const questions = [
  [
    'How does FixoWise check a shop?',
    'We review the registration details before listing a shop. Only customers who completed a repair there can leave a review.',
  ],
  [
    'Can I get a quote without visiting the shop?',
    'Send a description and photos first. A technician may need to examine the device before quoting a price.',
  ],
  [
    'What if a new device costs about the same?',
    'Open the quote and enter the price of a comparable replacement. FixoWise compares the two costs and factors in the repair warranty and how long the technician expects your device to last.',
  ],
  [
    'Where can I find my warranty?',
    'Open the repair in your dashboard. If the shop offered a warranty, the service record lists the terms and expiry date.',
  ],
];

export default function Home() {
  return (
    <div className="fg-wrap">
      <section className="fg-hero">
        <div className="fg-copy">
          <h1>Phone and laptop repairs</h1>
          <p>
            Find a shop near you. See what the parts and labour will cost before you agree to the
            repair.
          </p>
          <div className="fg-cta">
            <Button asChild size="lg">
              <Link href="/shops">Find repair services</Link>
            </Button>
            <Link className="fg-text-link" href="/dashboard/requests/new">
              Get repair estimate
            </Link>
          </div>
        </div>
        <Image
          className="fg-phone"
          src="/teardown.png"
          alt="A phone with its screen, battery and casing separated"
          width={1280}
          height={1280}
          sizes="(max-width: 720px) 75vw, 480px"
          priority
        />
      </section>
      <section className="fg-split" id="how-it-works">
        <h2>How it works</h2>
        <ol className="fg-process">
          <li>
            <h3>Choose a shop</h3>
            <p>
              Search for <Link href="/shops?type=SMARTPHONE">phone</Link> or{' '}
              <Link href="/shops?type=LAPTOP">laptop</Link> repairs in your area. Tell the shop what
              happened and attach a photo if it helps.
            </p>
          </li>
          <li id="intelligence">
            <h3>Review the quote</h3>
            <p>
              Check the diagnosis, price and turnaround time. You can compare the cost with a
              replacement or decline the quote.
            </p>
          </li>
          <li>
            <h3>Track your repair</h3>
            <p>
              Check whether the shop is waiting for parts or your device is ready to collect. Your
              service record stays in your dashboard.
            </p>
          </li>
        </ol>
      </section>
      <section className="fg-split fg-faq" id="faq">
        <h2>Common questions</h2>
        <div>
          {questions.map(([question, answer]) => (
            <details key={question}>
              <summary>
                {question}
                <ChevronDown size={18} aria-hidden="true" />
              </summary>
              <p>{answer}</p>
            </details>
          ))}
        </div>
      </section>
    </div>
  );
}
