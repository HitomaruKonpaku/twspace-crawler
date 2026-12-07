import axios from 'axios'
import { TwitterApi } from '../../src/apis/twitter-api'

// Twitter calls go through Bottleneck limiters with maxConcurrent 1-2,
// so a request that never settles blocks every later call.
describe('TwitterApi request timeout', () => {
  const headers = { authorization: 'x' }
  const calls: [string, () => Promise<unknown>][] = [
    ['getGuestToken', () => TwitterApi.getGuestToken()],
    ['getUsersLookup', () => TwitterApi.getUsersLookup(['a'], headers)],
    ['getUsersByUsernames', () => TwitterApi.getUsersByUsernames(['a'], headers)],
    ['getSpacesByCreatorIds', () => TwitterApi.getSpacesByCreatorIds(['1'], headers)],
    ['getSpacesByFleetsAvatarContent', () => TwitterApi.getSpacesByFleetsAvatarContent(['1'], headers)],
    ['getUserByFollowButtonInfo', () => TwitterApi.getUserByFollowButtonInfo('a')],
    ['getUserByScreenName', () => TwitterApi.getUserByScreenName('a', headers)],
    ['getUserTweets', () => TwitterApi.getUserTweets('1', headers)],
    ['getAudioSpaceById', () => TwitterApi.getAudioSpaceById('1', headers)],
    ['getLiveVideoStreamStatus', () => TwitterApi.getLiveVideoStreamStatus('k', headers)],
  ]

  const originalGet = axios.get
  const originalRequest = axios.request
  let configs: any[]

  beforeEach(() => {
    configs = []
    ;(axios as any).get = async (_url: string, config: any) => {
      configs.push(config)
      return { data: [] }
    }
    ;(axios as any).request = async (config: any) => {
      configs.push(config)
      return { data: {} }
    }
  })

  afterEach(() => {
    (axios as any).get = originalGet
    ;(axios as any).request = originalRequest
  })

  it.each(calls)('%s sets a finite timeout', async (_name, call) => {
    await call()
    expect(configs).toHaveLength(1)
    expect(configs[0].timeout).toBeGreaterThan(0)
    expect(configs[0].timeout).toBeLessThanOrEqual(120_000)
  })
})
