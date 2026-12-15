const saltSeasoning = 12;
const password = 'Mona Lisa?';

(async () => {
    if (password.length < 8 ) {console.log("Size matters!"); return;}
    if ( /^[a-z0-9]+$/i.test(password.replaceAll(" ", "")) ) {console.log("But its also about how you use it"); return;}
    if ( password.charAt(password.length - 1) === "!" ) {console.log("Bit cliche"); return;}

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
