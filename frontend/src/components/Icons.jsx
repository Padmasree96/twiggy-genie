import React from 'react';

function BaseIcon({ size = 18, className = '', children }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

export const SearchIcon = (props) => (
  <BaseIcon {...props}>
    <circle cx="11" cy="11" r="7" />
    <path d="m20 20-3.5-3.5" />
  </BaseIcon>
);

export const MenuBookIcon = (props) => (
  <BaseIcon {...props}>
    <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H12v18H6.5A2.5 2.5 0 0 0 4 23" />
    <path d="M20 5.5A2.5 2.5 0 0 0 17.5 3H12v18h5.5a2.5 2.5 0 0 1 2.5 2" />
  </BaseIcon>
);

export const BagIcon = (props) => (
  <BaseIcon {...props}>
    <path d="M6 8h12l1 12H5L6 8Z" />
    <path d="M9 8V6a3 3 0 0 1 6 0v2" />
  </BaseIcon>
);

export const ReceiptIcon = (props) => (
  <BaseIcon {...props}>
    <path d="M6 3h12v18l-3-2-3 2-3-2-3 2V3Z" />
    <path d="M9 8h6M9 12h6M9 16h3" />
  </BaseIcon>
);

export const CheckCircleIcon = (props) => (
  <BaseIcon {...props}>
    <circle cx="12" cy="12" r="9" />
    <path d="m8.5 12.5 2.3 2.3 4.7-5.1" />
  </BaseIcon>
);

export const ShieldIcon = (props) => (
  <BaseIcon {...props}>
    <path d="M12 3 5 6v6c0 4.8 3 7.8 7 9 4-1.2 7-4.2 7-9V6l-7-3Z" />
    <path d="m9.5 12.2 1.8 1.8 3.6-3.8" />
  </BaseIcon>
);

export const TruckIcon = (props) => (
  <BaseIcon {...props}>
    <path d="M3 6h11v10H3Z" />
    <path d="M14 9h4l3 3v4h-7Z" />
    <circle cx="7.5" cy="17.5" r="2" />
    <circle cx="17.5" cy="17.5" r="2" />
  </BaseIcon>
);

export const PlusIcon = (props) => (
  <BaseIcon {...props}>
    <path d="M12 5v14M5 12h14" />
  </BaseIcon>
);

export const SendIcon = (props) => (
  <BaseIcon {...props}>
    <path d="M22 2 11 13" />
    <path d="M22 2 15 22l-4-9-9-4 20-7Z" />
  </BaseIcon>
);

export const SparkIcon = (props) => (
  <BaseIcon {...props}>
    <path d="M12 3c.7 4.2 4.8 8.3 9 9-4.2.7-8.3 4.8-9 9-.7-4.2-4.8-8.3-9-9 4.2-.7 8.3-4.8 9-9Z" />
  </BaseIcon>
);

export const LeafIcon = (props) => (
  <BaseIcon {...props}>
    <path d="M19 5c-6.5 0-12 4.2-12 11 0 .7.1 1.4.3 2C14.1 18 19 12.8 19 5Z" />
    <path d="M5 19c2.5-3 6-6 10-8" />
  </BaseIcon>
);

export const ClockIcon = (props) => (
  <BaseIcon {...props}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7v5l3.2 1.8" />
  </BaseIcon>
);

export const LogOutIcon = (props) => (
  <BaseIcon {...props}>
    <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
    <path d="m16 17 5-5-5-5M21 12H9" />
  </BaseIcon>
);

export const MenuIcon = (props) => (
  <BaseIcon {...props}>
    <path d="M4 7h16M4 12h16M4 17h16" />
  </BaseIcon>
);

export const XIcon = (props) => (
  <BaseIcon {...props}>
    <path d="M6 6l12 12M18 6 6 18" />
  </BaseIcon>
);

export const ChevronIcon = ({ open = false, size = 15, className = '' }) => (
  <BaseIcon
    size={size}
    className={`${className} chevron ${open ? 'chevron-open' : ''}`}
  >
    <path d="m6 9 6 6 6-6" />
  </BaseIcon>
);

export const UserIcon = (props) => (
  <BaseIcon {...props}>
    <circle cx="12" cy="8" r="4" />
    <path d="M4 20c1.8-3.8 5-5.5 8-5.5s6.2 1.7 8 5.5" />
  </BaseIcon>
);

export const LayersIcon = (props) => (
  <BaseIcon {...props}>
    <path d="m12 3 9 4.5-9 4.5-9-4.5L12 3Z" />
    <path d="m3 12 9 4.5 9-4.5" />
    <path d="m3 16.5 9 4.5 9-4.5" />
  </BaseIcon>
);

export const AlertIcon = (props) => (
  <BaseIcon {...props}>
    <path d="M12 3 2.5 20h19L12 3Z" />
    <path d="M12 9.5v4.5M12 17h.01" />
  </BaseIcon>
);

export const CloseCircleIcon = (props) => (
  <BaseIcon {...props}>
    <circle cx="12" cy="12" r="9" />
    <path d="m9 9 6 6M15 9l-6 6" />
  </BaseIcon>
);

export const MapPinIcon = (props) => (
  <BaseIcon {...props}>
    <path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11Z" />
    <circle cx="12" cy="10" r="2.2" />
  </BaseIcon>
);

export const UtensilsIcon = (props) => (
  <BaseIcon {...props}>
    <path d="M4 3v7a2 2 0 0 0 4 0V3M6 10v11" />
    <path d="M16 3v18M16 3c2.5 0 4 2.5 4 6s-1.5 5-4 5" />
  </BaseIcon>
);

export function ToolIcon({ name, size = 15, className = '' }) {
  switch (name) {
    case 'search_restaurants':
      return <SearchIcon size={size} className={className} />;
    case 'get_menu':
      return <MenuBookIcon size={size} className={className} />;
    case 'add_to_cart':
    case 'view_cart':
      return <BagIcon size={size} className={className} />;
    case 'preview_order':
      return <ReceiptIcon size={size} className={className} />;
    case 'place_order':
      return <CheckCircleIcon size={size} className={className} />;
    case 'track_order':
      return <TruckIcon size={size} className={className} />;
    case 'cancel_order':
      return <CloseCircleIcon size={size} className={className} />;
    default:
      return <SparkIcon size={size} className={className} />;
  }
}
