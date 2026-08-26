'use strict';

// app/Sdspa/Navigation/RestaurantsSidebar.js

function freezeItem(item) {
  const output = {
    ...item,
  };

  if (Array.isArray(item.children)) {
    output.children = Object.freeze(
      item.children.map(
        freezeItem,
      ),
    );
  }

  return Object.freeze(output);
}

export const RESTAURANTS_SIDEBAR =
  Object.freeze(
    [
      {
        type: 'header',
        label: 'Restaurants',
      },

      {
        label: 'Overview',
        icon: 'tabler-building-store',
        href: '/restaurants',
        slug: 'restaurants',
      },

      {
        type: 'header',
        label: 'Explore',
      },

      {
        label: 'Discover',
        icon: 'tabler-compass',
        href: '/restaurants/discover',
        slug: 'restaurants/discover',
      },

      {
        label: 'Cuisines',
        icon: 'tabler-tools-kitchen-2',
        href: '/restaurants/cuisines',
        slug: 'restaurants/cuisines',

        children: [
          {
            label: 'African',
            href:
              '/restaurants/cuisines/african',

            slug:
              'restaurants/cuisines/african',
          },

          {
            label: 'Asian',
            href:
              '/restaurants/cuisines/asian',

            slug:
              'restaurants/cuisines/asian',
          },

          {
            label: 'Mediterranean',
            href:
              '/restaurants/cuisines/mediterranean',

            slug:
              'restaurants/cuisines/mediterranean',
          },
        ],
      },

      {
        label: 'Nearby',
        icon: 'tabler-map-pin',
        href: '/restaurants/nearby',
        slug: 'restaurants/nearby',
      },

      {
        type: 'header',
        label: 'My Restaurants',
      },

      {
        label: 'Favorites',
        icon: 'tabler-heart',
        href: '/restaurants/favorites',
        slug: 'restaurants/favorites',
      },

      {
        label: 'Reservations',
        icon: 'tabler-calendar-event',
        href: '/restaurants/reservations',
        slug: 'restaurants/reservations',
      },

      {
        label: 'My Reviews',
        icon: 'tabler-message-star',
        href: '/restaurants/reviews',
        slug: 'restaurants/reviews',
      },
    ].map(
      freezeItem,
    ),
  );

/**
 * Return the canonical Restaurants navigation tree.
 *
 * The tree is immutable and safe to share between requests.
 *
 * @returns {ReadonlyArray<object>}
 */
export function createRestaurantsSidebar() {
  return RESTAURANTS_SIDEBAR;
}

export default createRestaurantsSidebar;