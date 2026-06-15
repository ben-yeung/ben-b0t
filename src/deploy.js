const { REST } = require("@discordjs/rest");
const fs = require("fs");
const path = require("path");
const config = require("./config");
const { Routes } = require("discord-api-types/v9");

// Initializing slash commands
exports.initializeCommands = async (client) => {
  const commands = [];
  const unregisteredCommands = ["play"];
  const commandFiles = fs.readdirSync(path.resolve(__dirname, "./commands")).filter((f) => f.endsWith(".js"));
  var count = 0;

  for (const file of commandFiles) {
    const command = require(`./commands/${file}`);
    const name = command.data.name;
    if (unregisteredCommands.includes(name)) continue;
    commands.push(command.data.toJSON());
    client.commands.set(name, command);
    count++;
  }

  const rest = new REST({ version: "9" }).setToken(config.TOKEN);

  // Used for deleting all global commands. Be careful! Also takes time to cache.
  // Replace applicationCommands(client_id) with applicationGuildCommands(client_id, guild_id) to delete guild comms

  //   await rest.get(Routes.applicationCommands(config.CLIENT_ID)).then((data) => {
  //     const promises = [];
  //     for (const command of data) {
  //       const deleteUrl = `${Routes.applicationCommands(config.CLIENT_ID)}/${command.id}`;
  //       promises.push(rest.delete(deleteUrl));
  //     }
  //     return Promise.all(promises);
  //   });

  // Register globally (takes a while to cache). Always runs.
  await rest.put(Routes.applicationCommands(config.CLIENT_ID), { body: commands });

  // If a dev guild is configured, also register there for instant availability.
  if (config.GUILD_ID) {
    await rest
      .put(Routes.applicationGuildCommands(config.CLIENT_ID, config.GUILD_ID), { body: commands })
      .then(() => console.log(`Successfully loaded ${count} commands to dev guild.`))
      .catch(console.error);
  } else {
    console.log(`Successfully loaded ${count} commands globally.`);
  }
};
