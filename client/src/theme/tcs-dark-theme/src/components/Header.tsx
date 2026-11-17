import type { FC, ReactNode } from "react";
import "../styles/theme.css";

/**
 * TCS Header - Matches actual TCS website design
 * Shows TCS logo on left and TATA logo on right with golden borders
 */
export type HeaderProps = {
  tcsLogo?: {
    src: string;
    alt?: string;
    href?: string;
  };
  tataLogo?: {
    src: string;
    alt?: string;
    href?: string;
  };
  centerContent?: ReactNode;
};

export const Header: FC<HeaderProps> = ({
  tcsLogo = {
    src: "/assets/logos/tcs-logo-white.svg",
    alt: "Tata Consultancy Services",
    href: "/",
  },
  tataLogo = {
    src: "/assets/logos/tata-logo-white.svg",
    alt: "TATA",
    href: "/",
  },
  centerContent,
}) => (
  <header className="tcs-header">
    <div className="tcs-header__accent-bar" />
    <div className="tcs-header__container">
      <div className="tcs-header__left">
        <a
          className="tcs-header__brand tcs-header__brand--tcs"
          href={tcsLogo.href}
          aria-label="TCS Home"
        >
          <img
            className="tcs-header__brand-image"
            src={tcsLogo.src}
            alt={tcsLogo.alt ?? "TCS"}
          />
        </a>
      </div>
      {centerContent && (
        <div className="tcs-header__center">{centerContent}</div>
      )}
      <div className="tcs-header__right">
        <a
          className="tcs-header__brand tcs-header__brand--tata"
          href={tataLogo.href}
          aria-label="TATA Home"
        >
          <img
            className="tcs-header__brand-image tcs-header__brand-image--tata"
            src={tataLogo.src}
            alt={tataLogo.alt ?? "TATA"}
          />
        </a>
      </div>
    </div>
  </header>
);
