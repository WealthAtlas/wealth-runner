/** Something the page did or asked that can't be done, told to it with this status. Any other error is a fault, and logged. */
export class Refused extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
