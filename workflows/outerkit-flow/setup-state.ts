import { readDefault } from './machine.ts'

export const SETUP_COMMAND = 'outerkit-setup'

export const isSetUp = async (root: string, defaultBranch: string): Promise<boolean> => (await readDefault(root, defaultBranch, '.outerkit')) !== null
