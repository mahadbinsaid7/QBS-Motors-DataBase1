import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateStageBudgetTotal,
  countLeadsByStatus,
  filterLeads,
  getLeadSourceLabel,
  getLeadStatusLabel,
  groupLeadsByStage,
  matchesLeadSearch,
  sanitizeLeadPayload,
  validateStageTransition,
  type LeadRecord,
} from './leads';

test('sanitizeLeadPayload normalizes Pakistani phone and parses PKR budget', () => {
  const result = sanitizeLeadPayload({
    name: '  Faisal Mehmood ',
    phone: '03001234567',
    source: 'pakwheels',
    carInterest: 'Honda Civic Oriel 2021',
    budget: '5400000',
    status: 'interested',
    notes: 'Prefers white color, bumper-to-bumper genuine.',
  });

  assert.equal(result.name, 'Faisal Mehmood');
  assert.equal(result.phone, '0300-1234567');
  assert.equal(result.budget, 5400000);
  assert.equal(result.lostReason, '');
  assert.equal(getLeadSourceLabel(result.source), 'PakWheels');
  assert.equal(getLeadStatusLabel(result.status), 'Interested');
});

test('sanitizeLeadPayload requires lostReason when status is lost', () => {
  assert.throws(() =>
    sanitizeLeadPayload({
      name: 'Kamran Ali',
      phone: '03219876543',
      source: 'whatsapp',
      carInterest: 'Toyota Yaris 2022',
      budget: 4200000,
      status: 'lost',
      lostReason: '',
    })
  );

  const validLost = sanitizeLeadPayload({
    name: 'Kamran Ali',
    phone: '03219876543',
    source: 'whatsapp',
    carInterest: 'Toyota Yaris 2022',
    budget: 4200000,
    status: 'lost',
    lostReason: 'Bought from another showroom in Gulberg',
  });
  assert.equal(validLost.status, 'lost');
  assert.equal(validLost.lostReason, 'Bought from another showroom in Gulberg');
});

test('sanitizeLeadPayload rejects negative budget or invalid source', () => {
  assert.throws(() =>
    sanitizeLeadPayload({
      name: 'Salman',
      phone: '03001112233',
      source: 'whatsapp',
      carInterest: 'Suzuki Alto VXR',
      budget: -100,
      status: 'new',
    })
  );

  assert.throws(() =>
    sanitizeLeadPayload({
      name: 'Salman',
      phone: '03001112233',
      source: 'unknown_channel',
      carInterest: 'Suzuki Alto VXR',
      budget: 2400000,
      status: 'new',
    })
  );
});

test('groupLeadsByStage buckets leads accurately and totals stage PKR budgets', () => {
  const sample: LeadRecord[] = [
    {
      id: '1',
      ownerUid: 'u1',
      tenantId: 't1',
      name: 'Ali',
      phone: '0300-1111111',
      source: 'whatsapp',
      carInterest: 'Corolla 2020',
      budget: 4500000,
      status: 'new',
      lostReason: '',
      notes: '',
      createdAtMs: 1,
      updatedAtMs: 1,
    },
    {
      id: '2',
      ownerUid: 'u1',
      tenantId: 't1',
      name: 'Sara',
      phone: '0321-2222222',
      source: 'pakwheels',
      carInterest: 'Civic 2021',
      budget: 5500000,
      status: 'new',
      lostReason: '',
      notes: '',
      createdAtMs: 2,
      updatedAtMs: 2,
    },
    {
      id: '3',
      ownerUid: 'u1',
      tenantId: 't1',
      name: 'Bilal',
      phone: '0333-3333333',
      source: 'walk_in',
      carInterest: 'Alto 2023',
      budget: 2600000,
      status: 'test_drive',
      lostReason: '',
      notes: '',
      createdAtMs: 3,
      updatedAtMs: 3,
    },
  ];

  const grouped = groupLeadsByStage(sample);
  assert.equal(grouped.new.length, 2);
  assert.equal(grouped.test_drive.length, 1);
  assert.equal(grouped.sold.length, 0);
  assert.equal(calculateStageBudgetTotal(grouped.new), 10000000);
});

test('validateStageTransition enforces lost reason and sold terminal lock', () => {
  const missingReason = validateStageTransition({
    currentStatus: 'negotiating',
    nextStatus: 'lost',
    lostReason: '',
  });
  assert.equal(missingReason.allowed, false);
  assert.equal(missingReason.requiresLostReason, true);

  const validLost = validateStageTransition({
    currentStatus: 'negotiating',
    nextStatus: 'lost',
    lostReason: 'Price gap',
  });
  assert.equal(validLost.allowed, true);

  const soldLocked = validateStageTransition({
    currentStatus: 'sold',
    nextStatus: 'negotiating',
    isAdmin: false,
  });
  assert.equal(soldLocked.allowed, false);
});

test('filterLeads searches by customer name or phone (including unformatted digits) and filters by source and status', () => {
  const leads: LeadRecord[] = [
    {
      id: '1',
      ownerUid: 'u1',
      tenantId: 't1',
      name: 'Faisal Mehmood',
      phone: '0300-1234567',
      source: 'pakwheels',
      carInterest: 'Honda Civic 2021',
      budget: 5400000,
      status: 'interested',
      lostReason: '',
      notes: 'White color',
      createdAtMs: 1,
      updatedAtMs: 1,
    },
    {
      id: '2',
      ownerUid: 'u1',
      tenantId: 't1',
      name: 'Kamran Ali',
      phone: '0321-9876543',
      source: 'whatsapp',
      carInterest: 'Toyota Yaris 2022',
      budget: 4200000,
      status: 'new',
      lostReason: '',
      notes: '',
      createdAtMs: 2,
      updatedAtMs: 2,
    },
    {
      id: '3',
      ownerUid: 'u1',
      tenantId: 't1',
      name: 'Zara Tariq',
      phone: '0333-4445556',
      source: 'pakwheels',
      carInterest: 'Suzuki Swift 2023',
      budget: 4100000,
      status: 'new',
      lostReason: '',
      notes: '',
      createdAtMs: 3,
      updatedAtMs: 3,
    },
  ];

  // Search by customer name
  assert.deepEqual(
    filterLeads(leads, { search: 'faisal', sourceFilter: 'all', statusFilter: 'all' }).map(
      (l) => l.id
    ),
    ['1']
  );

  // Search by unformatted digits & +92 format against formatted phone
  assert.equal(matchesLeadSearch(leads[0], '03001234567'), true);
  assert.equal(matchesLeadSearch(leads[0], '+92 300 1234567'), true);
  assert.deepEqual(
    filterLeads(leads, { search: '0321987', sourceFilter: 'all', statusFilter: 'all' }).map(
      (l) => l.id
    ),
    ['2']
  );

  // Filter by source only
  assert.deepEqual(
    filterLeads(leads, { search: '', sourceFilter: 'pakwheels', statusFilter: 'all' }).map(
      (l) => l.id
    ),
    ['1', '3']
  );

  // Combined source + status filter
  assert.deepEqual(
    filterLeads(leads, { search: '', sourceFilter: 'pakwheels', statusFilter: 'new' }).map(
      (l) => l.id
    ),
    ['3']
  );

  const counts = countLeadsByStatus(
    filterLeads(leads, { search: '', sourceFilter: 'pakwheels', statusFilter: 'all' })
  );
  assert.equal(counts.new, 1);
  assert.equal(counts.interested, 1);
  assert.equal(counts.sold, 0);
});

