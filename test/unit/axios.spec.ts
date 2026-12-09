import axios from 'axios'
import { REQUEST_TIMEOUT } from '../../src/axios'

// Twitter calls go through Bottleneck limiters with maxConcurrent 1-2,
// so a request that never settles blocks every later call.
describe('axios default timeout', () => {
  it('is finite on the global axios and on instances created from it', () => {
    expect(axios.defaults.timeout).toBe(REQUEST_TIMEOUT)
    expect(REQUEST_TIMEOUT).toBeGreaterThan(0)
    expect(REQUEST_TIMEOUT).toBeLessThanOrEqual(120_000)
    expect(axios.create().defaults.timeout).toBe(REQUEST_TIMEOUT)
  })
})
