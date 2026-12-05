/* Shown to a signed-in user whose access token does not list the expenses app (no app_access.expenses). */
export const noAccessPage = () => ({
  get email() { return this.$store.auth.user?.email || ''; },
  signOut() { return this.$store.auth.signOut(); },
});
