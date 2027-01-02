import { Asset } from '../../core';

export function formatAssetTooltip(asset: Pick<Asset, 'name' | 'ticker' | 'isin'>): string {
  return `${asset.name} — ${asset.ticker} (${asset.isin})`;
}
