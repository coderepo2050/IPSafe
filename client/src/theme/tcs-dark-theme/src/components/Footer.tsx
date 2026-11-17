import type { FC, ReactNode } from "react";
import "../styles/theme.css";

/**
 * TCS Footer - Matches actual TCS website design
 * Shows TCS logo on left and TATA logo on right with golden borders
 */
export type FooterProps = {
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
  companyName?: string;
  copyrightText?: string;
  bottomSlot?: ReactNode;
};

export const Footer: FC<FooterProps> = ({
  tcsLogo = {
    src: "/assets/logos/tcs-logo-white.svg",
    alt: "Tata Consultancy Services",
    href: "https://www.tcs.com",
  },
  tataLogo = {
    src: "/assets/logos/tata-logo-white.svg",
    alt: "TATA",
    href: "https://www.tata.com",
  },
  companyName = "TATA Consultancy Services Limited",
  copyrightText,
  bottomSlot,
}) => (
  <footer className="tcs-footer">
    <div className="tcs-footer__accent-bar" />
    <div className="tcs-footer__container">
      {bottomSlot ? (
        bottomSlot
      ) : (
        <div className="tcs-footer__content">
          <div className="tcs-footer__left">
            <a
              className="tcs-footer__brand tcs-footer__brand--tcs"
              href={tcsLogo.href}
              aria-label="TCS Home"
            >
              <img
                className="tcs-footer__brand-image"
                src={tcsLogo.src}
                alt={tcsLogo.alt ?? "TCS"}
              />
            </a>
          </div>
          <div className="tcs-footer__center">
            <div className="tcs-footer__copyright">
              <p>
                ©{new Date().getFullYear()} {companyName}
              </p>
              {copyrightText && (
                <p className="tcs-footer__copyright-text">{copyrightText}</p>
              )}
            </div>
          </div>
          <div className="tcs-footer__right">
            <a
              className="tcs-footer__brand tcs-footer__brand--tata"
              href={tataLogo.href}
              aria-label="TATA Home"
            >
              <img
                className="tcs-footer__brand-image tcs-footer__brand-image--tata"
                src={tataLogo.src}
                alt={tataLogo.alt ?? "TATA"}
              />
            </a>
          </div>
        </div>
      )}
    </div>
  </footer>
);
