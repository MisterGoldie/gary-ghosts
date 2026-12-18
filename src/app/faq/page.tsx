import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "FAQ",
  description: "Learn about Gary Ghosts, V2 traits, rarity, and utility.",
};

const faqs = [
  {
    id: "why-ghosts",
    question: "Why Ghosts?",
    answer: "I created Ghost characters because I'm from Gary, Indiana. I feel like the ghost character represents the people in my city. Gary also has a documented history of paranormal events.",
  },
  {
    id: "og-traits",
    question: "Does V2 include all the OG traits?",
    answer: "Nope. I took some traits from the OG collection but also left some out. I made a few new traits for the V2 collection that aren’t present in the OG collection. I made sure to bring over most of my favorite traits from that original project into this new one.",
  },
  {
    id: "rarity",
    question: "What’s the NFT rarity?",
    answer: "There will be 5 tiers (Common, Uncommon, Rare, Epic, and a few legendarys). Trying to keep things simple.",
  },
  {
    id: "utility",
    question: "Utility?",
    answer: "Holders get access to 3-D models of real locations within Gary, Indiana. These locations will hold valuable information regarding the city, along with hidden gems and collectibles within the 3-D world to find. Our team plans to develop a full game around the city of Gary and the Gary Ghosts lore.",
  },
];

export default function FaqPage() {
  return (
    <div className="mx-auto w-full max-w-3xl px-5 py-12 lg:py-16">
      <nav className="flex items-center gap-2 text-xs text-muted" aria-label="Breadcrumb">
        <Link href="/" className="hover:text-bone">Home</Link>
        <span aria-hidden="true">/</span>
        <span aria-current="page">FAQ</span>
      </nav>

      <h1 className="mt-6 font-display text-4xl font-bold sm:text-6xl">FAQ</h1>

      <div className="mt-8 space-y-6">
        {faqs.map((faq) => (
          <section key={faq.id} className="panel p-6 sm:p-9" aria-labelledby={faq.id}>
            <h2 id={faq.id} className="font-display text-2xl font-semibold text-wisp sm:text-3xl">
              {faq.question}
            </h2>
            <p className="mt-4 text-base leading-relaxed text-bone/80 sm:text-lg">
              {faq.answer}
            </p>
          </section>
        ))}
      </div>
    </div>
  );
}
