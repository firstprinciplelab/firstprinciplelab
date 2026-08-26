'use strict';

import ChatRoom
  from '#models/ChatRoom.js';

import ChatMessage
  from '#models/ChatMessage.js';

import ChatMembership
  from '#models/ChatMembership.js';

const MODELS =
  Object.freeze([
    ChatRoom,
    ChatMessage,
    ChatMembership,
  ]);

export default class BackfillChatModelMetadata {
  async up() {
    const now =
      new Date();

    for (
      const ModelClass
      of MODELS
    ) {
      await backfillModel(
        ModelClass,
        now,
      );
    }
  }

  /*
   * Metadata backfills are intentionally not removed during rollback. Removing
   * version or timestamp fields would recreate invalid optimistic-concurrency
   * records.
   */
  async down() {
    return true;
  }
}

async function backfillModel(
  ModelClass,
  now,
) {
  const versionKey =
    ModelClass.versionKey ||
    null;

  if (versionKey) {
    await ModelClass.updateMany(
      {
        $or: [
          {
            [versionKey]: {
              $exists:
                false,
            },
          },

          {
            [versionKey]:
              null,
          },
        ],
      },
      {
        $set: {
          [versionKey]:
            0,
        },
      },
    );
  }

  if (
    ModelClass.timestamps !==
    true
  ) {
    return;
  }

  const createdAt =
    ModelClass.createdAt ||
    'createdAt';

  const updatedAt =
    ModelClass.updatedAt ||
    'updatedAt';

  await ModelClass.updateMany(
    {
      $or: [
        {
          [createdAt]: {
            $exists:
              false,
          },
        },

        {
          [createdAt]:
            null,
        },
      ],
    },
    {
      $set: {
        [createdAt]:
          now,
      },
    },
  );

  await ModelClass.updateMany(
    {
      $or: [
        {
          [updatedAt]: {
            $exists:
              false,
          },
        },

        {
          [updatedAt]:
            null,
        },
      ],
    },
    {
      $set: {
        [updatedAt]:
          now,
      },
    },
  );
}