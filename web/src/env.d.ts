/// <reference types="vite/client" />

// src/contract.ts mentions the Worker's Env in signatures the browser never uses.
type Env = unknown;
