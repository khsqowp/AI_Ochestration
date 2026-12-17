import { buildAllocationForm } from '../dialogs/allocation-dialog.mjs';
export default { id: 'allocation', title: '투자 분배 비율', render(el, { store }) { buildAllocationForm(el, store, { onDone: () => {} }); } };
