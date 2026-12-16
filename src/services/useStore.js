import { useSyncExternalStore } from 'react';
import { store } from './store.js';

export const useStore = () => useSyncExternalStore(store.subscribe, store.getState);
