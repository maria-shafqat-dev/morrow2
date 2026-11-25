import { FaFacebookF, FaInstagram, FaLinkedinIn, FaTiktok } from 'react-icons/fa';

const PLATFORM_ICONS = {
  instagram: FaInstagram,
  facebook: FaFacebookF,
  linkedin: FaLinkedinIn,
  tiktok: FaTiktok,
};

export function PlatformIcon({ platform, ...props }) {
  const Icon = PLATFORM_ICONS[platform];
  return Icon ? <Icon aria-hidden="true" focusable="false" {...props} /> : null;
}

export const PLATFORMS = {
  instagram: { label: 'Instagram', short: 'IG' },
  facebook: { label: 'Facebook', short: 'FB' },
  linkedin: { label: 'LinkedIn', short: 'IN' },
  tiktok: { label: 'TikTok', short: 'TT' },
};

export function platformLabel(platform) {
  return PLATFORMS[platform]?.label || platform;
}

export default function PlatformTile({ platform, size = 'md', showTitle = true }) {
  const meta = PLATFORMS[platform] || { label: platform, short: (platform || '?').slice(0, 2).toUpperCase() };
  return (
    <span
      className={`m-platform m-platform--${size} m-platform--${platform}`}
      title={showTitle ? meta.label : undefined}
      aria-label={meta.label}
      role="img"
    >
      {PLATFORM_ICONS[platform] ? <PlatformIcon platform={platform} className="m-platform__icon" /> : meta.short}
    </span>
  );
}
