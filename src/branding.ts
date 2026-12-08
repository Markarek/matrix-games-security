import branding from '../branding.json' with { type: 'json' };

export const APP_NAME = branding.title;
export const APP_SUBTITLE = branding.subtitle;
export const APP_FULL_NAME = `${APP_NAME} ${APP_SUBTITLE}`;
