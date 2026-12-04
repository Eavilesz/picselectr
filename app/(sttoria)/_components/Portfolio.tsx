import Image, { type StaticImageData } from "next/image";
import { site } from "@/lib/site";
import Eyebrow from "./Eyebrow";
import beach from "../_images/beach.jpg";
import brideWindow from "../_images/bride-window.jpg";
import gardenPond from "../_images/garden-pond.jpg";

type Photo = {
  src: StaticImageData;
  alt: string;
  wide: boolean;
  position?: string;
};

// One row: portrait, landscape, portrait. Stacks on small screens.
const photos: Photo[] = [
  {
    src: beach,
    alt: "Novios abrazados en la playa mientras el viento levanta el velo",
    wide: false,
  },
  {
    src: brideWindow,
    alt: "Retrato de la novia con velo junto a la ventana, en blanco y negro",
    wide: true,
    position: "object-[40%_center]",
  },
  {
    src: gardenPond,
    alt: "Novios posando sobre las rocas de un estanque rodeado de palmeras",
    wide: false,
    position: "object-[center_55%]",
  },
];

export default function Portfolio() {
  return (
    <section
      id="portafolio"
      aria-labelledby="portafolio-title"
      className="bg-graphite border-y border-white/[0.06] px-5 pb-24 pt-24 text-[#f1ebe2] sm:px-10 lg:px-16 lg:pb-38 lg:pt-44"
    >
      <div className="mx-auto max-w-298">
        <div className="reveal mb-14 flex flex-col items-center text-center lg:mb-26">
          <Eyebrow centered className="mb-7">
            Portafolio
          </Eyebrow>
          <h2
            id="portafolio-title"
            className="font-serif text-[clamp(44px,5.4vw,80px)] font-light leading-none"
          >
            Momentos
          </h2>
          <p aria-hidden className="mt-1 font-script text-[clamp(40px,4.4vw,64px)] leading-[1.2] text-brand-orange">
            que permanecen
          </p>
        </div>

        <div className="grid grid-cols-1 gap-3 md:h-[clamp(380px,44vw,620px)] md:grid-cols-[1fr_1.7fr_1fr] md:gap-6">
          {photos.map((photo) => (
            <figure
              key={photo.alt}
              className={`reveal group relative overflow-hidden md:aspect-auto md:h-full ${
                photo.wide ? "aspect-3/2" : "aspect-4/5"
              }`}
            >
              <Image
                src={photo.src}
                alt={photo.alt}
                fill
                sizes={photo.wide ? "(min-width: 768px) 46vw, 100vw" : "(min-width: 768px) 27vw, 100vw"}
                placeholder="blur"
                className={`object-cover transition-transform duration-[1600ms] ease-luxe group-hover:scale-[1.045] ${photo.position ?? ""}`}
              />
            </figure>
          ))}
        </div>

        {/* Most of the studio's work lives on Instagram */}
        <p className="reveal mt-12 text-center lg:mt-16">
          <a
            href={site.instagram}
            target="_blank"
            rel="noopener"
            className="group inline-flex items-center gap-3 text-[11px] uppercase tracking-[0.32em] text-ivory/70 transition-colors duration-500 hover:text-brand-orange"
          >
            Ver más en Instagram
            <span aria-hidden className="transition-transform duration-500 ease-luxe group-hover:translate-x-1">
              →
            </span>
          </a>
        </p>
      </div>
    </section>
  );
}
