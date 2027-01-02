import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import type { GaryStory } from "@/lib/gary-stories";
import { handwriting } from "./book-handwriting";
import styles from "./ShelfBook.module.css";

export function ShelfBook({ story, onClose, onTurnPage }: { story: GaryStory | "chapel"; onClose: () => void; onTurnPage: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [page, setPage] = useState(0);
  const title = story === "chapel" ? "Holy Bible" : story.title;
  const pages = story === "chapel" ? [{
    heading: "Matthews 14:26",
    paragraphs: ['When the disciples saw him walking on the lake, they were terrified. "It\'s a ghost, they said, and cried out in fear."'],
  }] : [
    { heading: story.dates, paragraphs: [story.introduction] },
    ...story.sections,
    { heading: "Sources", paragraphs: [] },
  ];
  const last = pages.length - 1;
  const bookImage = story === "chapel" ? undefined : story.bookImage ?? story.image;
  const photo = bookImage && (
    <Image src={bookImage.src} alt={bookImage.alt} width={bookImage.width}
      height={bookImage.height} sizes="420px" loading="eager" />
  );

  useEffect(() => {
    const book = dialog.current!;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    book.showModal();
    return () => {
      book.close();
      document.body.style.overflow = previous;
    };
  }, []);

  function turn(step: number) {
    const next = page + step;
    if (next < 0 || next > last) return;
    setPage(next);
    onTurnPage();
  }

  return (
    <dialog ref={dialog} aria-label={title} className={`${styles.book} ${handwriting.className}`}
      onCancel={onClose}
      onKeyDown={event => {
        if (event.altKey || event.ctrlKey || event.metaKey) return;
        if (event.key === "ArrowRight") turn(1);
        if (event.key === "ArrowLeft") turn(-1);
      }}>
      <button type="button" className={styles.close} aria-label="Close book" onClick={onClose}><span className="pad-hint">B &middot; Close </span>×</button>
      <div className={styles.spread}>
        <div className={styles.front}>
          <h3>{title}</h3>
          {photo}
          {story !== "chapel" && <p>{story.address}</p>}
        </div>
        <div className={styles.leaf}>
          <article key={page} aria-live="polite" tabIndex={0}>
            <h3>{pages[page].heading}</h3>
            {page === 0 && photo}
            {pages[page].paragraphs.map(text => <p key={text}>{text}</p>)}
            {story !== "chapel" && page === last && story.sources.map(source => (
              <p key={source.url}>
                <a href={source.url} target="_blank" rel="noopener noreferrer">{source.title}</a>
                <br />{source.publication}
              </p>
            ))}
          </article>
          {last > 0 && <div className={styles.turns}>
            <button type="button" data-page="previous" disabled={!page} onClick={() => turn(-1)}><span className="pad-hint">X &middot; </span>Previous</button>
            <span>{page + 1} / {pages.length}</span>
            <button type="button" data-page="next" disabled={page === last} onClick={() => turn(1)}><span className="pad-hint">A &middot; </span>Next</button>
          </div>}
        </div>
      </div>
    </dialog>
  );
}
