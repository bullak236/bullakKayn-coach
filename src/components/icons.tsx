import type { SVGProps } from 'react';
import type { Role } from '@/engine/types';

type IconProps = SVGProps<SVGSVGElement>;

export function SearchIcon(props: IconProps) {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      <circle cx="9" cy="9" r="5.5" />
      <path d="M13.2 13.2 17 17" />
    </svg>
  );
}

export function SwapIcon(props: IconProps) {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      <path d="M4 7h12l-3-3" />
      <path d="M16 13H4l3 3" />
    </svg>
  );
}

export function CloseIcon(props: IconProps) {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      <path d="M5.5 5.5 14.5 14.5" />
      <path d="M14.5 5.5 5.5 14.5" />
    </svg>
  );
}

export function ChevronDownIcon(props: IconProps) {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      <path d="m5.5 7.5 4.5 4.5 4.5-4.5" />
    </svg>
  );
}

export function AlertTriangleIcon(props: IconProps) {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      <path d="M10 3.2 17.4 16H2.6L10 3.2Z" />
      <path d="M10 8v3.6" />
      <circle cx="10" cy="13.8" r="0.6" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function SwordsIcon(props: IconProps) {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      <path d="M14.5 3.5h2v2l-8.5 8.5-2-2 8.5-8.5Z" />
      <path d="m5 13-2 2" />
      <path d="m4.5 11.5 4 4" />
      <path d="M5.5 3.5h-2v2l4.2 4.2" />
      <path d="m15 13 2 2" />
    </svg>
  );
}

export function CompassIcon(props: IconProps) {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      <circle cx="10" cy="10" r="7" />
      <path d="m12.8 7.2-1.8 4.6-4.6 1.8 1.8-4.6 4.6-1.8Z" />
    </svg>
  );
}

export function ArrowRightIcon(props: IconProps) {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      <path d="M4 10h12" />
      <path d="m11.5 5.5 4.5 4.5-4.5 4.5" />
    </svg>
  );
}

export function RoleIcon({
  role,
  ...props
}: IconProps & { role: Role }) {
  switch (role) {
    case 'TOP':
      return (
        <svg
          viewBox="0 0 20 20"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.75}
          aria-hidden="true"
          {...props}
        >
          <path d="M4 14V4h10" strokeWidth={2.2} />
          <path d="M16 6v10H6" strokeOpacity={0.35} />
        </svg>
      );
    case 'JUNGLE':
      return (
        <svg
          viewBox="0 0 20 20"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.75}
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
          {...props}
        >
          <path d="M10 16.5V8" />
          <path d="M10 12c-3.5-1-5-4-4.5-7.5 3.5.5 5 3 4.5 7.5Z" />
          <path d="M10 13.5c3.2-.8 4.8-3.4 4.5-6.5-3 .4-4.5 2.6-4.5 6.5Z" />
        </svg>
      );
    case 'MID':
      return (
        <svg
          viewBox="0 0 20 20"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.75}
          strokeLinecap="round"
          aria-hidden="true"
          {...props}
        >
          <path d="M4 16 16 4" strokeWidth={2.2} />
          <path d="M4 9V4h5" strokeOpacity={0.35} />
          <path d="M16 11v5h-5" strokeOpacity={0.35} />
        </svg>
      );
    case 'ADC':
      return (
        <svg
          viewBox="0 0 20 20"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.75}
          aria-hidden="true"
          {...props}
        >
          <path d="M16 6v10H6" strokeWidth={2.2} />
          <path d="M4 14V4h10" strokeOpacity={0.35} />
        </svg>
      );
    case 'SUPPORT':
      return (
        <svg
          viewBox="0 0 20 20"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.75}
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
          {...props}
        >
          <path d="M10 3.5 15.5 6v4.5c0 3.2-2.3 5.5-5.5 6.5-3.2-1-5.5-3.3-5.5-6.5V6L10 3.5Z" />
          <path d="M10 7.5v5" />
          <path d="M7.5 10h5" />
        </svg>
      );
  }
}
