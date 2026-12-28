import Image from "next/image";

export const BRAND_LOGO_SRC = "/brand/techstar-group-logo.png";
export const PRODUCT_NAME = "TechStar Preboarding";
export const PRODUCT_TAGLINE = "HR & TA Workspace";

type BrandLockupSize = "sm" | "md" | "lg";

const LOGO_WIDTHS: Record<BrandLockupSize, number> = {
  sm: 126,
  md: 148,
  lg: 180,
};

interface BrandLockupProps {
  size?: BrandLockupSize;
  className?: string;
  hideTagline?: boolean;
  subtitle?: string;
}

export function BrandLockup({
  size = "md",
  className,
  hideTagline = false,
  subtitle = PRODUCT_TAGLINE,
}: BrandLockupProps) {
  const logoWidth = LOGO_WIDTHS[size];
  return (
    <div
      className={`hr-brand-lockup hr-brand-lockup-${size}${className ? ` ${className}` : ""}`}
    >
      <Image
        src={BRAND_LOGO_SRC}
        alt="TechStar Group"
        width={494}
        height={152}
        sizes={`${logoWidth}px`}
        className="hr-brand-logo-img"
        style={{ width: logoWidth, height: "auto" }}
      />
      {!hideTagline && (
        <div className="hr-brand-tagline">
          <span className="hr-brand-tagline-product">Preboarding</span>
          <span className="hr-brand-tagline-sep" aria-hidden="true">
            ·
          </span>
          <span className="hr-brand-tagline-sub">{subtitle}</span>
        </div>
      )}
    </div>
  );
}
