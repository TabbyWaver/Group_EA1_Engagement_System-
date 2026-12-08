const saltSeasoning = 12;
const password = 'Mona Lisa';

(async () => {
    try {
        const hash = await require('bcrypt').hash(password, saltSeasoning);
        console.log(hash);
    } catch (err) {
        console.error('WHAT ARE YOU DOING!!!!!', err);
        throw err;
    }
})();

// Guide for dummys:
// Change the password at the top of this file
// run from root: node db/password_generator.js
// run from root: npm run db:reset
