import { describe, expect, it } from 'vitest';
import { findFlags } from './flags';

describe('findFlags', () => {
  describe('open_ended patterns', () => {
    it('detects "etc" with or without period', () => {
      let flags = findFlags('Need logo, website, etc.');
      expect(flags).toHaveLength(1);
      expect(flags[0].kind).toBe('open_ended');
      expect(flags[0].quote).toBe('etc.');
      expect(flags[0].why).toBe('Open-ended list (etc)');

      flags = findFlags('Logo, website, etc needed');
      expect(flags).toHaveLength(1);
      expect(flags[0].quote).toBe('etc');
    });

    it('detects "and more"', () => {
      const flags = findFlags('Logo, website, and more things');
      expect(flags).toHaveLength(1);
      expect(flags[0].kind).toBe('open_ended');
      expect(flags[0].quote).toBe('and more');
      expect(flags[0].why).toBe('Open-ended list (and more)');
    });

    it('detects unlimited revisions or changes', () => {
      let flags = findFlags('Need unlimited revisions please');
      expect(flags).toHaveLength(1);
      expect(flags[0].kind).toBe('open_ended');
      expect(flags[0].quote).toBe('unlimited revisions');
      expect(flags[0].why).toBe('Unlimited revisions or changes');

      flags = findFlags('With unlimited changes');
      expect(flags).toHaveLength(1);
      expect(flags[0].quote).toBe('unlimited changes');
    });

    it('detects vague comparisons', () => {
      const flags = findFlags('Like Amazon but simple');
      expect(flags).toHaveLength(1);
      expect(flags[0].kind).toBe('open_ended');
      expect(flags[0].quote).toBe('Like Amazon but simple');
      expect(flags[0].why).toBe('Vague comparison');
    });

    it('does not flag normal text', () => {
      const flags = findFlags('Need a modern website with 5 pages');
      expect(flags).toHaveLength(0);
    });
  });

  describe('contradiction patterns', () => {
    it('detects one page vs multi-page features (blog)', () => {
      const flags = findFlags('Need a single page website with a blog');
      expect(flags).toHaveLength(1);
      expect(flags[0].kind).toBe('contradiction');
      expect(flags[0].quote).toEqual(['single page', 'blog']);
      expect(flags[0].why).toBe('One page contradicts multi-page features');
    });

    it('detects one page vs login', () => {
      const flags = findFlags('One page site with user login');
      expect(flags).toHaveLength(1);
      expect(flags[0].kind).toBe('contradiction');
      expect(flags[0].quote).toEqual(['One page', 'login']);
    });

    it('detects one page vs shop/store', () => {
      let flags = findFlags('One page with online shop');
      expect(flags).toHaveLength(1);
      expect(flags[0].quote).toEqual(['One page', 'shop']);

      flags = findFlags('Single page with store');
      expect(flags).toHaveLength(1);
      expect(flags[0].quote).toEqual(['Single page', 'store']);
    });

    it('detects one page vs booking', () => {
      const flags = findFlags('One page site with booking system');
      expect(flags).toHaveLength(1);
      expect(flags[0].quote).toEqual(['One page', 'booking']);
    });

    it('detects no login vs authentication mentions (sign in)', () => {
      const flags = findFlags('No login needed but users can sign in');
      expect(flags).toHaveLength(1);
      expect(flags[0].kind).toBe('contradiction');
      expect(flags[0].quote).toEqual(['No login', 'sign in']);
      expect(flags[0].why).toBe('No login contradicts authentication requirement');
    });

    it('detects no login vs accounts', () => {
      const flags = findFlags('No login but users need accounts');
      expect(flags).toHaveLength(1);
      expect(flags[0].quote).toEqual(['No login', 'accounts']);
    });

    it('does not flag when only one pattern matches', () => {
      let flags = findFlags('Need a single page website');
      expect(flags).toHaveLength(0);

      flags = findFlags('Need a shop website');
      expect(flags).toHaveLength(0);

      flags = findFlags('No login required');
      expect(flags).toHaveLength(0);
    });

    it('does not flag when neither pattern matches', () => {
      const flags = findFlags('Need a 5 page website with contact form');
      expect(flags).toHaveLength(0);
    });
  });

  describe('multiple flags', () => {
    it('can detect multiple flags in one text', () => {
      const flags = findFlags('One page site with blog, etc.');
      expect(flags).toHaveLength(2);
      expect(flags[0].kind).toBe('open_ended');
      expect(flags[1].kind).toBe('contradiction');
    });
  });

  describe('Hinglish open-ended scope and contradictions', () => {
    it('flags aur bhi, wagairah, jitne chahiye, jaisa amazon lekin simple, and unlimited changes', () => {
      expect(findFlags('menu, gallery, aur bhi chahiye')[0].kind).toBe('open_ended');
      expect(findFlags('photo, video wagairah dal dena')[0].kind).toBe('open_ended');
      expect(findFlags('jitne chahiye utne pages bana dena')[0].kind).toBe('open_ended');
      expect(findFlags('jaisa amazon lekin simple chahiye')[0]).toMatchObject({
        kind: 'open_ended',
        why: 'Vague comparison',
      });
      expect(findFlags('design me unlimited changes milenge na')[0].kind).toBe('open_ended');
    });

    it('detects Hinglish contradictions safely across word boundaries', () => {
      const onePageBlog = findFlags('ek page ka website chahiye aur blog bhi');
      expect(onePageBlog[0]).toMatchObject({
        kind: 'contradiction',
        quote: ['ek page', 'blog'],
      });

      const noLoginAccounts = findFlags('login nahi chahiye par accounts hone chahiye');
      expect(noLoginAccounts[0]).toMatchObject({
        kind: 'contradiction',
        quote: ['login nahi', 'accounts'],
      });
    });
  });
});
