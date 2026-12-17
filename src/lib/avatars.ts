export const AVATARS: { id: string; emoji: string; bg: string }[] = [
  { id: 'a1', emoji: '🐱', bg: '#FFD6A5' },
  { id: 'a2', emoji: '🐶', bg: '#CAFFBF' },
  { id: 'a3', emoji: '🐼', bg: '#E4E4F7' },
  { id: 'a4', emoji: '🦊', bg: '#FFC6A0' },
  { id: 'a5', emoji: '🐸', bg: '#B8F2A5' },
  { id: 'a6', emoji: '🐵', bg: '#F5D7A1' },
  { id: 'a7', emoji: '🦁', bg: '#FFE07A' },
  { id: 'a8', emoji: '🐯', bg: '#FFC28A' },
  { id: 'a9', emoji: '🐰', bg: '#FFC8DD' },
  { id: 'a10', emoji: '🐨', bg: '#CDE7F0' },
  { id: 'a11', emoji: '🐙', bg: '#E5B8F4' },
  { id: 'a12', emoji: '🦄', bg: '#BDE0FE' },
];
export const avatarOf = (id: string) => AVATARS.find((a) => a.id === id) ?? AVATARS[0];
