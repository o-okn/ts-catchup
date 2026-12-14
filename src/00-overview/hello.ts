import { greet, type User } from "./user.ts";

const user: User = { name: "gopher", age: 16 };
console.log(greet(user));
