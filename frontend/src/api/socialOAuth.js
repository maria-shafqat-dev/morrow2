import api from './axios';

const stateKey = (platform) => `morrow-social-oauth:${platform}`;

export async function beginSocialOAuth(platform) {
  const { data } = await api.get(`/social/connect/${platform}`, { withCredentials: true });
  if (!data.auth_url) throw new Error('The social platform did not return an authorization URL.');
  if (platform !== 'tiktok') {
    if (!data.state) throw new Error('The social platform did not return a security state. Please try again.');
    window.sessionStorage.setItem(stateKey(platform), data.state);
  }
  window.location.assign(data.auth_url);
}

export function consumeSocialOAuthState(platform, receivedState) {
  const key = stateKey(platform);
  const expectedState = window.sessionStorage.getItem(key);
  window.sessionStorage.removeItem(key);
  return Boolean(expectedState && receivedState && expectedState === receivedState);
}
