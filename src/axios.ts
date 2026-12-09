import axios from 'axios'

// Requests run through Bottleneck limiters (maxConcurrent 1-2); one hung socket would block them forever.
export const REQUEST_TIMEOUT = 30_000

axios.defaults.timeout = REQUEST_TIMEOUT
