import type { Device } from '../../src/contract';
import { list } from './words';

/** The grants as one phrase: "your camera, your microphone and your location". */
export const devicesSaid = (devices: Device[]) => list(devices.map((d) => `your ${d}`));

/** What an app can ask for, said beside the button that adds it. Nothing when it asks for none. */
export const DeviceLine = ({ devices }: { devices: Device[] }) => (devices.length > 0 ? <p class="muted">Can ask for {devicesSaid(devices)}</p> : null);
