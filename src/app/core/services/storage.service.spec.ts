import { TestBed } from '@angular/core/testing';
import { Asset } from '../models/asset.model';
import { DEFAULT_SEED_ASSETS } from '../models/portfolio.model';
import { StorageService } from './storage.service';

describe('StorageService', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({});
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('should seed default assets when localStorage has no entry', () => {
    const service = TestBed.inject(StorageService);
    expect(service.assets().length).toBe(DEFAULT_SEED_ASSETS.length);
  });

  it('should persist an empty asset list and not reseed on reload', () => {
    const service = TestBed.inject(StorageService);
    for (const asset of [...service.assets()]) {
      service.deleteAsset(asset.id);
    }
    TestBed.flushEffects();

    expect(service.assets()).toEqual([]);
    expect(localStorage.getItem('dipwise_assets')).toBe('[]');

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({});
    const reloaded = TestBed.inject(StorageService);
    expect(reloaded.assets()).toEqual([]);
  });

  it('should upsert by id only and not overwrite another asset with the same ISIN', () => {
    const service = TestBed.inject(StorageService);
    const existing = service.assets()[0];
    const initialCount = service.assets().length;

    const updated: Asset = { ...existing, name: 'Updated Name' };
    service.saveAsset(updated);
    expect(service.assets().length).toBe(initialCount);
    expect(service.assets().find((a) => a.id === existing.id)?.name).toBe('Updated Name');

    const sameIsinDifferentId: Asset = {
      ...existing,
      id: 'different-id',
      name: 'Second Entry',
    };
    service.saveAsset(sameIsinDifferentId);
    expect(service.assets().length).toBe(initialCount + 1);
    expect(service.assets().find((a) => a.id === existing.id)?.name).toBe('Updated Name');
    expect(service.assets().find((a) => a.id === 'different-id')?.name).toBe('Second Entry');
  });
});
