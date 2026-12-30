import AsyncStorage from '@react-native-async-storage/async-storage';
import { createProHintGate } from './firstRunPaywall';

export const proHintGate = createProHintGate(AsyncStorage);
