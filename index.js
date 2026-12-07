require('dotenv').config();
const {
  Client,
  Events,
  GatewayIntentBits,
  REST,
  Routes,
  SlashCommandBuilder,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  PermissionFlagsBits,
  MessageFlags,
} = require('discord.js');

const ORDER_LIST_CHANNEL_ID = '1507080505642848346';
const VOUCH_CHANNEL_ID = '1507023855544434869';
const ADMIN_ROLE_IDS = ['1507235070640128181', '1507005574909395125'];
const TICKET_OPENER_ROLE_ID = '1507289233272868974';
const NOTED_CATEGORY_ID = '1507279696939716658';
const DELIVERED_CATEGORY_ID = '1507279760550531124';

// ---- edit your messages here ----
const MSG = {
  // embed on the order list (the [noted-message])
  notedTitle: '📝 Noted',
  // sent in the ticket channel (the [noted-message2])
  notedTicket: (item, placedBy) =>
    `## <:6_:1579125660889383013>    ** order confirmed!** 
<:9_:1579125750588768358>items ordered : 
  <:aeriline:1507285248394788986>   **${item}**

-# 𝗉𝗅𝖾𝖺𝗌𝖾 𝗐𝖺𝗂𝗍 𝗉𝖺𝗍𝗂𝖾𝗇𝗍𝗅𝗒 𝗐𝗁𝗂𝗅𝖾 𝗐𝖾 𝗉𝗋𝗈𝖼𝖾𝗌𝗌 𝗒𝗈𝗎𝗋 𝗈𝗋𝖽𝖾𝗋 ~ <:emoji_2:1507253556623970485>`,
  // order list embed after pressing Done
  doneTitle: '✅ Done',
  // sent in the ticket channel after marking the order delivered
  doneTicket: (item) =>
    `## <:6_:1579125660889383013>    ** order delivered!** 
<:9_:1579125750588768358>items ordered : 
  <:aeriline:1507285248394788986>   **${item}**
-# please leave a  \`\`vouch\`\``,
};

const DONE_CHANNEL_NAME = 'done-pls-vouch';
// ---------------------------------

const client = new Client({ intents: [GatewayIntentBits.Guilds] });
const notedOrders = new Map();
const doneTicketIds = new Set();
const completedVouches = new Set();

const command = new SlashCommandBuilder()
  .setName('noted')
  .setDescription('Note an order')
  .addStringOption((o) =>
    o.setName('item').setDescription('The item ordered').setRequired(true)
  )
  .addUserOption((o) =>
    o.setName('placed_by').setDescription('Who placed the order').setRequired(true)
  )
  .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels);

// discord channel names: lowercase, no spaces, max 100 chars
function toChannelName(text) {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s-_]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .slice(0, 100);
}

client.once(Events.ClientReady, async (c) => {
  console.log(`Logged in as ${c.user.tag}`);
  const rest = new REST({ version: '10' }).setToken(process.env.DISCORD_TOKEN);
  const route = process.env.GUILD_ID
    ? Routes.applicationGuildCommands(process.env.CLIENT_ID, process.env.GUILD_ID)
    : Routes.applicationCommands(process.env.CLIENT_ID);
  await rest.put(route, { body: [command.toJSON()] });
  console.log('Slash command registered');
});

client.on(Events.InteractionCreate, async (interaction) => {
  try {
    // /noted
    if (interaction.isChatInputCommand() && interaction.commandName === 'noted') {
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });

      const item = interaction.options.getString('item');
      const placedByUser = interaction.options.getUser('placed_by', true);
      const placedBy = `<@${placedByUser.id}>`;
      const openerId = placedByUser.id;

      const ticket = interaction.channel;

      const orderChannel = await client.channels.fetch(ORDER_LIST_CHANNEL_ID);

      const embed = new EmbedBuilder()
        .setColor(0x2b2d31)
        .setDescription(`_ _
_ _       <:14:1579127481737289948><:14:1579127481737289948><:16:1579127549059932253><:14:1579127481737289948><:14:1579127481737289948><:16:1579127549059932253><:14:1579127481737289948><:14:1579127481737289948><:16:1579127549059932253><:14:1579127481737289948><:16:1579127549059932253><:16:1579127549059932253>
## _ _     <:6_:1579125660889383013>   __order submitted !__
_ _       <:11:1579125826186911935>   **order** : ${item}
_ _       update : __**   processing  **__<a:ludeng:1579143129942982756>
_ _ 
-# _ _         <:aeriline:1507285248394788986>     <:emoji_2:1507253556623970485>  by : ${placedBy}
-# _ _         <:aeriline:1507285248394788986>     <:emoji_2:1507253556623970485>  <:4_:1579125549354320002> :  <#${ticket.id}>`);

      const orderMessage = await orderChannel.send({ embeds: [embed] });
      notedOrders.set(ticket.id, { item, placedBy, openerId, orderMessageId: orderMessage.id });
      const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setLabel('Queue')
          .setStyle(ButtonStyle.Link)
          .setURL(`https://discord.com/channels/${interaction.guildId}/${ORDER_LIST_CHANNEL_ID}/${orderMessage.id}`),
        new ButtonBuilder()
          .setCustomId(`done:${ticket.id}:${openerId}`)
          .setLabel('Done')
          .setStyle(ButtonStyle.Success)
      );
      const ticketEmbed = new EmbedBuilder()
        .setColor(0x2b2d31)
        .setDescription(MSG.notedTicket(item, placedBy));
      await ticket.send({ embeds: [ticketEmbed], components: [row] });
      await ticket.setParent(NOTED_CATEGORY_ID, { lockPermissions: false });
      await interaction.editReply('Noted ✅');

      // rename last, discord only allows 2 renames per 10 min per channel
      await ticket.setName(toChannelName(`noted-${item}`));
      return;
    }

    if (interaction.isButton() && interaction.customId.startsWith('vouchdone:')) {
      const [, ticketId, encodedOpenerId] = interaction.customId.split(':');
      const openerId = encodedOpenerId ?? notedOrders.get(ticketId)?.openerId;
      if (!openerId || !interaction.guild) {
        await interaction.reply({
          content: 'Could not identify the ticket opener to remove the role.',
          flags: MessageFlags.Ephemeral,
        });
        return;
      }

      if (completedVouches.has(ticketId)) {
        await interaction.reply({
          content: 'The vouch has already been marked as completed.',
          flags: MessageFlags.Ephemeral,
        });
        return;
      }

      const opener = await interaction.guild.members.fetch(openerId);
      await opener.roles.remove(TICKET_OPENER_ROLE_ID);
      completedVouches.add(ticketId);
      const oldEmbed = interaction.message.embeds[0];
      const doneVouchEmbed = EmbedBuilder.from(oldEmbed).setDescription(
        oldEmbed.description?.replace(
          '-# please leave a  ``vouch``',
          '-# vouch completed'
        ) ?? oldEmbed.description
      );
      const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setLabel('vouch')
          .setStyle(ButtonStyle.Link)
          .setURL(`https://discord.com/channels/${interaction.guildId}/${VOUCH_CHANNEL_ID}`),
        new ButtonBuilder()
          .setCustomId(`vouchdone:${ticketId}:${openerId}`)
          .setLabel('done vouch')
          .setStyle(ButtonStyle.Secondary)
          .setDisabled(true)
      );
      await interaction.update({ embeds: [doneVouchEmbed], components: [row] });
      return;
    }

    // Done button
    if (interaction.isButton() && interaction.customId.startsWith('done:')) {
      const [, ticketId, encodedOpenerId] = interaction.customId.split(':');
      const recorded = notedOrders.get(ticketId);
      const openerId = encodedOpenerId ?? recorded?.openerId;

      const memberRoles = interaction.member?.roles;
      const isAdmin = memberRoles?.cache
        ? ADMIN_ROLE_IDS.some((roleId) => memberRoles.cache.has(roleId))
        : Array.isArray(memberRoles)
          ? ADMIN_ROLE_IDS.some((roleId) => memberRoles.includes(roleId))
          : false;

      if (!isAdmin) {
        await interaction.reply({
          content: 'Only the admin role can mark an order as done.',
          flags: MessageFlags.Ephemeral,
        });
        return;
      }

      if (doneTicketIds.has(ticketId)) {
        await interaction.reply({
          content: 'This order has already been marked as done.',
          flags: MessageFlags.Ephemeral,
        });
        return;
      }

      if (!openerId || !interaction.guild) {
        await interaction.reply({
          content: 'Could not identify the ticket opener to assign the role.',
          flags: MessageFlags.Ephemeral,
        });
        return;
      }

      const opener = await interaction.guild.members.fetch(openerId);
      await opener.roles.add(TICKET_OPENER_ROLE_ID);
      doneTicketIds.add(ticketId);
      const item = recorded?.item ?? 'order';
      const placedBy = recorded?.placedBy ?? '';

      const queueButton = interaction.message.components
        .flatMap((row) => row.components)
        .find((button) => button.style === ButtonStyle.Link);
      const remainingComponents = queueButton
        ? [
            new ActionRowBuilder().addComponents(
              new ButtonBuilder()
                .setLabel(queueButton.label)
                .setStyle(ButtonStyle.Link)
                .setURL(queueButton.url)
            ),
          ]
        : [];
      await interaction.update({ components: remainingComponents });

      const ticket = await client.channels.fetch(ticketId).catch(() => null);
      if (!ticket) return;

      if (recorded?.orderMessageId) {
        const orderChannel = await client.channels.fetch(ORDER_LIST_CHANNEL_ID).catch(() => null);
        if (orderChannel) {
          const orderMessage = await orderChannel.messages.fetch(recorded.orderMessageId).catch(() => null);
          const oldEmbed = orderMessage?.embeds[0];
          if (oldEmbed) {
            const doneEmbed = EmbedBuilder.from(oldEmbed)
              .setColor(0x2b2d31)
              .setDescription(
                oldEmbed.description?.replace(
                  'update : __**   processing  **__<a:ludeng:1579143129942982756>',
                  'update : __**   delivered  **__   <a:pinkverify:1507276946961207316> '
                ) ?? oldEmbed.description
              );
            await orderMessage.edit({ embeds: [doneEmbed] });
          }
        }
      }

      const doneTicketEmbed = new EmbedBuilder()
        .setColor(0x2b2d31)
        .setDescription(MSG.doneTicket(item));
      const vouchRow = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setLabel('vouch')
          .setStyle(ButtonStyle.Link)
          .setURL(`https://discord.com/channels/${interaction.guildId}/${VOUCH_CHANNEL_ID}`),
        new ButtonBuilder()
          .setCustomId(`vouchdone:${ticketId}:${openerId}`)
          .setLabel('done vouch')
          .setStyle(ButtonStyle.Secondary)
      );
      await ticket.send({ embeds: [doneTicketEmbed], components: [vouchRow] });
      await ticket.setParent(DELIVERED_CATEGORY_ID, { lockPermissions: false });
      await ticket.setName(DONE_CHANNEL_NAME);
    }
  } catch (err) {
    console.error(err);
    if (interaction.isRepliable()) {
      const content = err?.code === 50013
        ? "I could not manage the ticket-opener role. Give the bot Manage Roles and move that role below the bot's highest role."
        : 'Something went wrong, check the console.';
      const response = { content, flags: MessageFlags.Ephemeral };
      const reply = interaction.deferred || interaction.replied
        ? interaction.followUp(response)
        : interaction.reply(response);
      reply.catch((replyError) => console.error('Could not send interaction error reply:', replyError));
    }
  }
});

client.login(process.env.DISCORD_TOKEN);
