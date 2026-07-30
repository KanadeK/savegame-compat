export function up(save) {
  save.nonce = Math.random();
  return save;
}
