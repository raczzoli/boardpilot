import type { JSX } from 'preact';
import { cx } from './components/ui';
import { PUBLISHER_LOGO } from './brand-logo';
import markSvg from './brand-mark.svg?raw';

/** One source for the app mark, favicon and standalone report. */
export const BRAND_MARK_URI = `data:image/svg+xml,${encodeURIComponent(markSvg)}`;
export const BRAND_MARK_REPORT_SVG = markSvg.replace('<svg ', '<svg width="22" height="22" aria-hidden="true" ');

export function BrandMark({ size = 20, class: cls }: { size?: number; class?: string }) {
  return <img src={BRAND_MARK_URI} alt="" aria-hidden="true" data-testid="brand-mark" class={cls} width={size} height={size} draggable={false} />;
}

/** Publisher credit, separate from the BoardPilot product mark. */
export function PublisherLogo({ height = 20, class: cls }: { height?: number; class?: string }) {
  return <img src={PUBLISHER_LOGO} alt="R89 Repairs" class={cx('hos-logo', cls)} style={{ height: `${height}px`, width: 'auto' }} draggable={false} />;
}

export function PublisherByline({ height = 15, class: cls, ...rest }: JSX.HTMLAttributes<HTMLSpanElement> & { height?: number }) {
  return (
    <span
      class={cx('inline-flex items-center gap-1.5 text-muted', cls as string)}
      title="BoardPilot by R89 Repairs"
      {...rest}
    >
      <span class="text-[11px]">OFFLINE</span>
      <PublisherLogo height={height} />
    </span>
  );
}
