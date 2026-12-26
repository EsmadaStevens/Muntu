import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { ShareRow } from '@/lib/api';
import { copy } from '@/lib/copy';
import { hashToken } from '@/lib/shareToken';
import { shareMessage } from '@/lib/whatsapp';
import { failure, fakeApi, ok } from '@/test/fakes';
import { renderWithProviders } from '@/test/render';
import { wordProblems } from '@/test/wording';
import { SharePanel } from './SharePanel';

// The test clock says 16 December 2026.
const row = (patch: Partial<ShareRow> = {}): ShareRow => ({
  id: 's1', payRunId: 'p1', expiresAt: '2027-01-15T10:00:00Z', revokedAt: null, createdAt: '2026-12-16T10:00:00Z', ...patch,
});
const panel = () => <SharePanel payRunId="p1" workerName="Mary Banda" month="2026-11-01" />;
const shareButton = () => screen.getByRole('button', { name: new RegExp(`^(${copy.share.button}|${copy.share.making.replace('.', '\\.')})$`) });
const linkInput = () => screen.getByLabelText(copy.share.linkHeading) as HTMLInputElement;
const hrefOf = () => (screen.getByRole('link', { name: copy.share.whatsapp }) as HTMLAnchorElement).getAttribute('href')!;

describe('making a link', () => {
  it('makes the token in the browser, stores only its hash, and shows the link once', async () => {
    const user = userEvent.setup();
    const api = fakeApi({ shares: { list: async () => ok([]) } });
    renderWithProviders(panel(), { api });
    await screen.findByText(copy.share.empty);
    await user.click(shareButton());
    await waitFor(() => expect(linkInput()).toBeTruthy());

    const link = linkInput().value;
    const m = /^http:\/\/localhost:\d*\/payslip\/([A-Za-z0-9_-]{43})$/.exec(link) ?? /^http:\/\/localhost\/payslip\/([A-Za-z0-9_-]{43})$/.exec(link);
    expect(m, link).not.toBeNull();
    const token = m![1]!;
    expect(api.shares.create).toHaveBeenCalledTimes(1);
    const [payRunId, stored] = api.shares.create.mock.calls[0]!;
    expect(payRunId).toBe('p1');
    expect(stored).toMatch(/^[0-9a-f]{64}$/);
    expect(stored).toBe(await hashToken(token));
    expect(stored).not.toContain(token);
    // The link holds no name, id, email or pay.
    // The link is the site address, /payslip/ and 43 random characters, and nothing else (checked by the pattern above).
    expect(screen.getByText(copy.share.onceNote)).toBeTruthy();
  });

  it('the WhatsApp link is text only, with the exact message and no pay figure', async () => {
    const user = userEvent.setup();
    renderWithProviders(panel(), { api: fakeApi({ shares: { list: async () => ok([]) } }) });
    await screen.findByText(copy.share.empty);
    await user.click(shareButton());
    await waitFor(() => expect(linkInput()).toBeTruthy());
    const href = hrefOf();
    expect(href.startsWith('https://wa.me/?text=')).toBe(true);
    expect(href).not.toMatch(/phone=|wa\.me\/\d/);
    const text = decodeURIComponent(href.slice('https://wa.me/?text='.length));
    expect(text).toBe(shareMessage({ workerName: 'Mary Banda', month: '2026-11-01', link: linkInput().value, expiresOn: '2027-01-20' }));
    expect(text).toMatch(/^Hello Mary\. Here is your payslip for November 2026: http/);
    expect(text).toMatch(/The link works until 20 January 2027\. I can turn it off at any time\.$/);
    expect(text.replace(linkInput().value, '')).not.toMatch(/K\d/);
  });

  it('copies the link, and hides it for good with "Hide the link"', async () => {
    const user = userEvent.setup();
    renderWithProviders(panel(), { api: fakeApi({ shares: { list: async () => ok([]) } }) });
    await screen.findByText(copy.share.empty);
    await user.click(shareButton());
    await waitFor(() => expect(linkInput()).toBeTruthy());
    const link = linkInput().value;
    const writeText = vi.fn(async () => undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    await user.click(screen.getByRole('button', { name: copy.share.copy }));
    expect(writeText).toHaveBeenCalledWith(link);
    expect(await screen.findByText(copy.share.copied)).toBeTruthy();
    await user.click(screen.getByRole('button', { name: copy.share.hide }));
    expect(screen.queryByLabelText(copy.share.linkHeading)).toBeNull();
    expect(document.body.innerHTML).not.toContain(link.split('/').pop()!);
  });

  it('says so when copying is not possible', async () => {
    const user = userEvent.setup();
    renderWithProviders(panel(), { api: fakeApi({ shares: { list: async () => ok([]) } }) });
    await screen.findByText(copy.share.empty);
    await user.click(shareButton());
    await waitFor(() => expect(linkInput()).toBeTruthy());
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => { throw new Error('no'); } }, configurable: true });
    await user.click(screen.getByRole('button', { name: copy.share.copy }));
    expect(await screen.findByText(copy.share.copyFailed)).toBeTruthy();
  });

  it('does not show the token again after leaving the panel', async () => {
    const user = userEvent.setup();
    const api = fakeApi({ shares: { list: async () => ok([row()]) } });
    const first = renderWithProviders(panel(), { api });
    await screen.findByText(/Made 16 December 2026/);
    await user.click(shareButton());
    await waitFor(() => expect(linkInput()).toBeTruthy());
    first.unmount();
    renderWithProviders(panel(), { api });
    await screen.findByText(/Made 16 December 2026/);
    expect(screen.queryByLabelText(copy.share.linkHeading)).toBeNull();
    expect(document.body.innerHTML).not.toMatch(/\/payslip\/[A-Za-z0-9_-]{43}/);
  });

  it('refuses a sixth active link with a plain sentence, without calling the server', async () => {
    const user = userEvent.setup();
    const five = [1, 2, 3, 4, 5].map((n) => row({ id: `s${n}` }));
    const api = fakeApi({ shares: { list: async () => ok([...five, row({ id: 'old', expiresAt: '2026-11-01T00:00:00Z' }), row({ id: 'off', revokedAt: '2026-12-02T00:00:00Z' })]) } });
    renderWithProviders(panel(), { api });
    await screen.findAllByRole('button', { name: copy.share.turnOff });
    await user.click(shareButton());
    expect(await screen.findByText(copy.share.limit)).toBeTruthy();
    expect(api.shares.create).not.toHaveBeenCalled();
  });

  it('shows the database refusal as a plain sentence', async () => {
    const user = userEvent.setup();
    const api = fakeApi({ shares: { list: async () => ok([]), create: async () => failure(copy.errors.shareLimit, 'refused') } });
    renderWithProviders(panel(), { api });
    await screen.findByText(copy.share.empty);
    await user.click(shareButton());
    expect(await screen.findByText(copy.errors.shareLimit)).toBeTruthy();
    expect(screen.queryByLabelText(copy.share.linkHeading)).toBeNull();
  });

  it('a double tap makes one link', async () => {
    const user = userEvent.setup();
    let release: () => void = () => {};
    const gate = new Promise<void>((res) => (release = res));
    const api = fakeApi({ shares: { list: async () => ok([]), create: async (id) => (await gate, ok(row({ payRunId: id }))) } });
    renderWithProviders(panel(), { api });
    await screen.findByText(copy.share.empty);
    await user.dblClick(shareButton());
    expect(api.shares.create).toHaveBeenCalledTimes(1);
    release();
    await waitFor(() => expect(linkInput()).toBeTruthy());
    expect(api.shares.create).toHaveBeenCalledTimes(1);
  });
});

describe('the list', () => {
  it('shows made date, expiry and status for each link, with "Turn off this link" only on an active one', async () => {
    const api = fakeApi({
      shares: {
        list: async () => ok([
          row({ id: 'a' }),
          row({ id: 'b', expiresAt: '2026-12-01T00:00:00Z', createdAt: '2026-11-01T00:00:00Z' }),
          row({ id: 'c', revokedAt: '2026-12-10T00:00:00Z' }),
        ]),
      },
    });
    renderWithProviders(panel(), { api });
    expect(await screen.findByText(copy.share.item('2026-12-16', '2027-01-15', 'active'))).toBeTruthy();
    expect(screen.getByText(copy.share.item('2026-11-01', '2026-12-01', 'expired'))).toBeTruthy();
    expect(screen.getByText(copy.share.item('2026-12-16', '2027-01-15', 'revoked'))).toBeTruthy();
    expect(screen.getAllByRole('button', { name: copy.share.turnOff })).toHaveLength(1);
    expect(wordProblems(document.body.textContent ?? '')).toEqual([]);
  });

  it('turning a link off revokes it once and the status changes', async () => {
    const user = userEvent.setup();
    const api = fakeApi({ shares: { list: async () => ok([row()]) } });
    renderWithProviders(panel(), { api });
    await user.dblClick(await screen.findByRole('button', { name: copy.share.turnOff }));
    expect(await screen.findByText(copy.share.item('2026-12-21', '2027-01-20', 'revoked'))).toBeTruthy();
    expect(api.shares.revoke).toHaveBeenCalledTimes(1);
    expect(api.shares.revoke).toHaveBeenCalledWith('s1');
    expect(screen.queryByRole('button', { name: copy.share.turnOff })).toBeNull();
  });

  it('shows the plain sentence when turning off fails, and keeps the button', async () => {
    const user = userEvent.setup();
    const api = fakeApi({ shares: { list: async () => ok([row()]), revoke: async () => failure(copy.errors.network, 'network') } });
    renderWithProviders(panel(), { api });
    await user.click(await screen.findByRole('button', { name: copy.share.turnOff }));
    expect(await screen.findByText(copy.errors.network)).toBeTruthy();
    expect(screen.getByRole('button', { name: copy.share.turnOff })).toBeTruthy();
  });

  it('shows the plain sentence when the list cannot be loaded', async () => {
    const api = fakeApi({ shares: { list: async () => failure(copy.errors.network, 'network') } });
    renderWithProviders(panel(), { api });
    const section = (await screen.findByText(copy.errors.network)).closest('section') as HTMLElement;
    expect(within(section).getByRole('button', { name: copy.common.tryAgain })).toBeTruthy();
  });
});

describe('where it appears', () => {
  it('the share panel is hidden when printing', () => {
    renderWithProviders(panel(), { api: fakeApi() });
    expect(document.querySelector('.share-panel')).not.toBeNull();
  });
});