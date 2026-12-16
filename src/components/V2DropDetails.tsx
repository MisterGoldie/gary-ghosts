import { gen2MintDate } from "@/lib/config";

const publicMintStart = new Date(gen2MintDate.getTime() + 4 * 60 * 60 * 1000);
const mintEnd = new Date("2027-01-01T05:59:00.000Z");
const dateFormatter = new Intl.DateTimeFormat("en-US", {
  month: "long",
  day: "numeric",
  year: "numeric",
  timeZone: "America/Chicago",
});
const timeFormatter = new Intl.DateTimeFormat("en-US", {
  hour: "numeric",
  minute: "2-digit",
  timeZone: "America/Chicago",
});

function timeLabel(date: Date) {
  const label = timeFormatter.format(date);
  return label === "12:00 PM" ? "12 noon" : label;
}

export function V2DropDetails() {
  return (
    <section className="panel mt-12 p-6 text-center sm:p-8" aria-labelledby="drop-details-heading">
      <h2 id="drop-details-heading" className="font-display text-3xl font-semibold">Drop Details</h2>
      <p className="mt-2 text-sm text-muted">
        <time dateTime={gen2MintDate.toISOString()}>{dateFormatter.format(gen2MintDate)}</time>
        {" / All times CST"}
      </p>

      <dl className="mt-6 grid gap-4 md:grid-cols-3">
        <div className="rounded-2xl border border-spectral/25 bg-spectral/5 p-5">
          <dt className="text-xs uppercase tracking-[0.16em] text-spectral">Holder mint</dt>
          <dd className="mt-3">
            <p className="font-display text-3xl font-semibold text-spectral">Free</p>
            <p className="mt-2 text-sm leading-relaxed text-bone/80">
              For Scary Garys, OG Gary Ghosts, and Cupscription holders
            </p>
            <p className="mt-2 text-sm font-semibold text-spectral">Limit: 2 free mints per wallet address</p>
            <p className="mt-4 text-sm font-semibold">
              <time dateTime={gen2MintDate.toISOString()}>{timeLabel(gen2MintDate)}</time>
              {" to "}
              <time dateTime={publicMintStart.toISOString()}>{timeLabel(publicMintStart)}</time>
            </p>
          </dd>
        </div>

        <div className="rounded-2xl border border-wisp/25 bg-wisp/5 p-5">
          <dt className="text-xs uppercase tracking-[0.16em] text-wisp">Public mint</dt>
          <dd className="mt-3">
            <p className="font-display text-3xl font-semibold text-wisp">0.007 ETH</p>
            <p className="mt-2 text-sm leading-relaxed text-bone/80">Open to everyone</p>
            <p className="mt-4 text-sm font-semibold">
              Starts at <time dateTime={publicMintStart.toISOString()}>{timeLabel(publicMintStart)}</time>
            </p>
          </dd>
        </div>

        <div className="panel-soft p-5">
          <dt className="text-xs uppercase tracking-[0.16em] text-muted">Mint ends</dt>
          <dd className="mt-3">
            <p className="font-display text-3xl font-semibold">New Year&apos;s Eve</p>
            <p className="mt-2 text-sm leading-relaxed text-bone/80">{dateFormatter.format(mintEnd)}</p>
            <p className="mt-4 text-sm font-semibold">
              <time dateTime={mintEnd.toISOString()}>{timeLabel(mintEnd)} CST</time>
            </p>
          </dd>
        </div>
      </dl>
    </section>
  );
}
