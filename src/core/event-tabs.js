/* Tab ids shown on an event page for each event type. Shared by the event page and the manage dialog preview. */
export function tabsForType(type) {
  return [
    ...(type === 'gifts' ? ['gifts'] : []),
    ...(type === 'anniversary' ? ['anniversary'] : []),
    'expenses',
    'balances',
    'payments',
  ];
}
