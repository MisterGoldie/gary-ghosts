import Image from "next/image";
import Link from "next/link";
import { MusicPlayer } from "./MusicPlayer";
import { SiteMenu } from "./SiteMenu";
import logo from "../../public/sidelogo.webp";

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-50 border-b border-hairline/70 bg-void/85 backdrop-blur-md">
      <div className="mx-auto flex h-20 w-full max-w-5xl items-center justify-between gap-4 px-5">
        <Link href="/" className="flex items-center">
          <Image
            src={logo}
            alt="Gary Ghost"
            width={1000}
            height={630}
            priority
            fetchPriority="high"
            sizes="96px"
            className="h-14 w-auto"
          />
        </Link>

        <div className="flex items-center gap-2 sm:gap-3">
          <MusicPlayer />
          <SiteMenu />
        </div>
      </div>
    </header>
  );
}
