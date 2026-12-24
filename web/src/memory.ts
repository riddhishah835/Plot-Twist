/** What this phone remembers: the player's name, and the seat to return to after a refresh. */
interface Seat {
  code: string;
  token: string;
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
  forgetSeat: () => write('seat', null),
};
