declare const userIdBrand: unique symbol;
declare const orderIdBrand: unique symbol;

export type UserID = string & { readonly [userIdBrand]: true };
export type OrderID = string & { readonly [orderIdBrand]: true };

function isUserID(s: string): s is UserID {
  return /^u_[0-9a-z]+$/.test(s);
}

function isOrderID(s: string): s is OrderID {
  return /^o_[0-9a-z]+$/.test(s);
}

export function parseUserID(s: string): UserID {
  if (!isUserID(s)) {
    throw new Error(`invalid user id: ${s}`);
  }
  return s;
}

export function parseOrderID(s: string): OrderID {
  if (!isOrderID(s)) {
    throw new Error(`invalid order id: ${s}`);
  }
  return s;
}

export function findOrders(user: UserID): OrderID[] {
  return [parseOrderID(`o_${user.replace(/^u_/, "")}1`)];
}
