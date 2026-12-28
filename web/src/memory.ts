/** What this phone remembers: the player's name, and the seat to return to after a refresh. */
interface Seat {
  code: string;
  token: string;
  /** Set when the seat was made elsewhere and nobody has sat in it yet. */
  name?: string;
}

function read<T>(key: string): T | null {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null') as T | null;
  } catch {
    return null;
  }
}

function write(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Private browsing can refuse storage. The game still works, but a refresh loses the seat.
  }
}

export const memory = {
  name: () => read<string>('name') ?? '',
  saveName: (name: string) => write('name', name),
  seat: (code: string) => {
    const seat = read<Seat>('seat');
    return seat?.code === code ? seat : null;
  },
  saveSeat: (seat: Seat) => write('seat', seat),
  soundOff: () => read<boolean>('soundOff') ?? false,
  gifsOff: () => read<boolean>('gifsOff') ?? false,
  set: (key: 'soundOff' | 'gifsOff', value: boolean) => write(key, value),
  forgetSeat: () => write('seat', null),
};
