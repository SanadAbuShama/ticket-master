import { describe, expect, it } from 'vitest';
import { generateTicketCode } from './ticket.utils.js';

describe('generateTicketCode', () => {
  it('returns 22 URL-safe characters', () => {
    expect(generateTicketCode()).toMatch(/^[A-Za-z0-9_-]{22}$/);
  });

  it('returns a different code every time', () => {
    const codes = Array.from({ length: 1000 }, () => generateTicketCode());

    expect(new Set(codes).size).toBe(1000);
  });
});
