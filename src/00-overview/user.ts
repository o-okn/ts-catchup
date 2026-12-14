export type User = {
  name: string;
  age: number;
};

export function greet(user: User): string {
  return `${user.name} (${user.age})`;
}
